// Saltmere: the world itself.
//
// This module grows the map (districts, roads, buildings, props, the sea and the river),
// owns the player and the Saltrunner, keeps the errand chain moving and answers the one
// question the interface keeps asking: which way is the next job?
//
// It has no drawing and no browser in it, so the same code runs the game and the screenshot
// scenes. Nothing here allocates a frame's worth of garbage in the steady state.

import {
  CAMERA, DISTRICTS, DISTRICT_STYLE, GEN, LANDMARKS, PLAYER, QUESTS, REACH,
  RIVER, RIVER_HALF, ROAD_EDGES, ROAD_NODES, ROAD_WIDTH, SEA, VEHICLE, WORLD,
} from './config.js';
import { createRng } from './random.js';
import { buildGraph, nearestNode, polylineLength, shortestPath } from './pathfind.js';

export const EVENT_QUEST = 1;
export const EVENT_FINISH = 2;
export const EVENT_BOARD = 4;
export const EVENT_EXIT = 8;
export const EVENT_DENIED = 16;

function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

function pointInPolygon(x, y, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const xi = polygon[i][0];
    const yi = polygon[i][1];
    const xj = polygon[j][0];
    const yj = polygon[j][1];
    const hit = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (hit) inside = !inside;
  }
  return inside;
}

/** The distance from a point to a polyline, and the closest point on it. */
function closestOnPolyline(x, y, points) {
  let best = Infinity;
  let bx = 0;
  let by = 0;
  for (let i = 1; i < points.length; i += 1) {
    const ax = points[i - 1][0];
    const ay = points[i - 1][1];
    const cx = points[i][0];
    const cy = points[i][1];
    const dx = cx - ax;
    const dy = cy - ay;
    const length2 = dx * dx + dy * dy;
    let t = length2 === 0 ? 0 : ((x - ax) * dx + (y - ay) * dy) / length2;
    t = clamp(t, 0, 1);
    const px = ax + dx * t;
    const py = ay + dy * t;
    const d = Math.hypot(x - px, y - py);
    if (d < best) {
      best = d;
      bx = px;
      by = py;
    }
  }
  return { distance: best, x: bx, y: by };
}

/** How far a point is from the nearest road centre line. */
function distanceToRoads(x, y, segments) {
  let best = Infinity;
  for (const segment of segments) {
    const dx = segment.bx - segment.ax;
    const dy = segment.by - segment.ay;
    const length2 = dx * dx + dy * dy;
    let t = length2 === 0 ? 0 : ((x - segment.ax) * dx + (y - segment.ay) * dy) / length2;
    t = clamp(t, 0, 1);
    const d = Math.hypot(x - (segment.ax + dx * t), y - (segment.ay + dy * t));
    if (d < best) best = d;
  }
  return best;
}

function rectsOverlap(a, b, margin) {
  return a.x - margin < b.x + b.w && a.x + a.w + margin > b.x && a.y - margin < b.y + b.h && a.y + a.h + margin > b.y;
}

/** Push a circle out of a rectangle, along the shortest way out. */
function pushOutOfRect(circle, rect) {
  const closestX = clamp(circle.x, rect.x, rect.x + rect.w);
  const closestY = clamp(circle.y, rect.y, rect.y + rect.h);
  const dx = circle.x - closestX;
  const dy = circle.y - closestY;
  const distance = Math.hypot(dx, dy);
  if (distance > circle.radius) return false;
  if (distance > 0.0001) {
    const push = circle.radius - distance;
    circle.x += (dx / distance) * push;
    circle.y += (dy / distance) * push;
  } else {
    // Inside the rectangle: leave by the nearest face.
    const left = circle.x - rect.x;
    const right = rect.x + rect.w - circle.x;
    const top = circle.y - rect.y;
    const bottom = rect.y + rect.h - circle.y;
    const least = Math.min(left, right, top, bottom);
    if (least === left) circle.x = rect.x - circle.radius;
    else if (least === right) circle.x = rect.x + rect.w + circle.radius;
    else if (least === top) circle.y = rect.y - circle.radius;
    else circle.y = rect.y + rect.h + circle.radius;
  }
  return true;
}

export function createWorld(seed) {
  const rng = createRng(seed);
  const graph = buildGraph(ROAD_NODES, ROAD_EDGES);
  const segments = [];
  for (const [from, to] of ROAD_EDGES) {
    const a = ROAD_NODES[from];
    const b = ROAD_NODES[to];
    segments.push({ from, to, ax: a[0], ay: a[1], bx: b[0], by: b[1] });
  }

  const buildings = [];
  const props = [];
  const lamps = [];
  const occupancy = new Map();
  const cellKey = (cx, cy) => cx * 10007 + cy;

  function occupied(x, y, w, h, margin) {
    const cx = Math.floor(x / 160);
    const cy = Math.floor(y / 160);
    for (let ix = cx - 1; ix <= cx + 1; ix += 1) {
      for (let iy = cy - 1; iy <= cy + 1; iy += 1) {
        const list = occupancy.get(cellKey(ix, iy));
        if (!list) continue;
        for (const other of list) {
          if (rectsOverlap({ x, y, w, h }, other, margin)) return true;
        }
      }
    }
    return false;
  }

  function addBuilding(building) {
    buildings.push(building);
    const cx = Math.floor(building.x / 160);
    const cy = Math.floor(building.y / 160);
    for (let ix = cx - 1; ix <= cx + 1; ix += 1) {
      for (let iy = cy - 1; iy <= cy + 1; iy += 1) {
        const key = cellKey(ix, iy);
        let list = occupancy.get(key);
        if (!list) {
          list = [];
          occupancy.set(key, list);
        }
        list.push(building);
      }
    }
  }

  function inWater(x, y) {
    if (pointInPolygon(x, y, SEA)) return true;
    return closestOnPolyline(x, y, RIVER).distance < RIVER_HALF;
  }

  // ---- grow the districts -------------------------------------------------
  for (const district of DISTRICTS) {
    const style = DISTRICT_STYLE[district.id];
    const cellsX = Math.floor(district.w / GEN.cell);
    const cellsY = Math.floor(district.h / GEN.cell);
    for (let cx = 0; cx < cellsX; cx += 1) {
      for (let cy = 0; cy < cellsY; cy += 1) {
        const baseX = district.x + cx * GEN.cell;
        const baseY = district.y + cy * GEN.cell;
        const centreX = baseX + GEN.cell / 2;
        const centreY = baseY + GEN.cell / 2;
        if (!rng.chance(style.density)) {
          // Not a building: maybe a tree, a rock or a stack of crates.
          if (rng.chance(GEN.propChance)) {
            addProp(district.id, centreX + rng.range(-30, 30), centreY + rng.range(-30, 30));
          }
          continue;
        }
        const w = rng.range(34, 76);
        const h = rng.range(26, 58);
        const x = baseX + rng.range(4, Math.max(6, GEN.cell - w - 4));
        const y = baseY + rng.range(4, Math.max(6, GEN.cell - h - 4));
        const cx2 = x + w / 2;
        const cy2 = y + h / 2;
        if (inWater(cx2, cy2)) continue;
        if (distanceToRoads(cx2, cy2, segments) < ROAD_WIDTH / 2 + GEN.roadClear - 40) continue;
        let tooClose = false;
        for (const landmark of LANDMARKS) {
          if (Math.hypot(cx2 - landmark.x, cy2 - landmark.y) < GEN.landmarkClear) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;
        if (occupied(x, y, w, h, 12)) continue;
        addBuilding({
          x, y, w, h,
          height: rng.range(style.hMin, style.hMax),
          kind: rng.pick(style.kinds),
          district: district.id,
          wall: style.wall,
          roof: style.roof,
          detail: rng.int(0, 3),
          seed: rng.int(0, 9999),
        });
      }
    }
  }

  function addProp(district, x, y) {
    if (inWater(x, y)) return;
    if (distanceToRoads(x, y, segments) < ROAD_WIDTH / 2 + 12) return;
    let kind = 'rock';
    if (district === 'grove' || district === 'lowfield' || district === 'heath') kind = rng.chance(0.72) ? 'tree' : 'rock';
    else if (district === 'pan') kind = rng.chance(0.5) ? 'crystal' : 'rock';
    else if (district === 'cairn') kind = rng.chance(0.5) ? 'cairnstone' : 'tree';
    else if (district === 'harbour') kind = rng.chance(0.55) ? 'crate' : 'barrel';
    else kind = rng.chance(0.55) ? 'crate' : 'barrel';
    props.push({ x, y, kind, size: rng.range(0.8, 1.45), seed: rng.int(0, 9999), district });
  }

  // Lamps and quay posts along every road, and piers out into the harbour water.
  for (const segment of segments) {
    const length = Math.hypot(segment.bx - segment.ax, segment.by - segment.ay);
    const steps = Math.floor(length / 190);
    const nx = -(segment.by - segment.ay) / length;
    const ny = (segment.bx - segment.ax) / length;
    for (let i = 1; i <= steps; i += 1) {
      const t = i / (steps + 1);
      const x = segment.ax + (segment.bx - segment.ax) * t;
      const y = segment.ay + (segment.by - segment.ay) * t;
      lamps.push({ x: x + nx * (ROAD_WIDTH / 2 + 12), y: y + ny * (ROAD_WIDTH / 2 + 12), seed: rng.int(0, 9999) });
      lamps.push({ x: x - nx * (ROAD_WIDTH / 2 + 12), y: y - ny * (ROAD_WIDTH / 2 + 12), seed: rng.int(0, 9999) });
    }
  }
  for (let i = 0; i < 5; i += 1) {
    lamps.push({ x: 560 + i * 96, y: 420 + i * 34, pier: true, seed: rng.int(0, 9999) });
  }

  // ---- the player, the hauler and the errands ------------------------------
  const player = {
    x: ROAD_NODES.market[0], y: ROAD_NODES.market[1] + 120,
    vx: 0, vy: 0,
    radius: PLAYER.radius,
    facing: -Math.PI / 2,
    inVehicle: false,
    walkPhase: 0,
    stepTimer: 0,
  };
  const vehicle = {
    x: ROAD_NODES.dock[0] + 74, y: ROAD_NODES.dock[1] + 40,
    angle: -0.4,
    speed: 0,
    radius: VEHICLE.radius,
    occupied: false,
    steam: 0,
  };
  const particles = [];

  const state = {
    player,
    vehicle,
    particles,
    buildings,
    props,
    lamps,
    quests: {
      index: 0,
      completed: [],
      dwell: 0,
      inRange: false,
      distance: 0,
      banner: '',
      bannerTime: 0,
      bannerSub: '',
      finished: false,
    },
    route: [],
    routeLength: 0,
    straightLine: 0,
    district: 'harbour',
    districtName: 'Harbourmend',
    onRoad: true,
    time: 0,
    beaconLit: false,
    speed: 0,
    hint: '',
  };

  function landmarkById(id) {
    for (const landmark of LANDMARKS) if (landmark.id === id) return landmark;
    return LANDMARKS[0];
  }

  function districtAt(x, y) {
    for (const district of DISTRICTS) {
      if (x >= district.x && x < district.x + district.w && y >= district.y && y < district.y + district.h) return district;
    }
    return { id: 'heath', name: 'The Heath' };
  }

  function nearWater(x, y) {
    return inWater(x, y);
  }

  function resolveCollisions(body) {
    let hit = false;
    for (const building of buildings) {
      if (body.x + body.radius < building.x || body.x - body.radius > building.x + building.w) continue;
      if (body.y + body.radius < building.y || body.y - body.radius > building.y + building.h) continue;
      if (pushOutOfRect(body, building)) hit = true;
    }
    return hit;
  }

  // The river and the sea are not walkable, except at the Span Bridge.
  function resolveWater(body) {
    if (pointInPolygon(body.x, body.y, SEA)) {
      const edge = closestOnPolyline(body.x, body.y, SEA);
      const dx = body.x - edge.x;
      const dy = body.y - edge.y;
      const length = Math.hypot(dx, dy) || 1;
      body.x = edge.x + (dx / length) * (body.radius + 4);
      body.y = edge.y + (dy / length) * (body.radius + 4);
      return true;
    }
    const bridge = ROAD_NODES.bridge;
    if (Math.hypot(body.x - bridge[0], body.y - bridge[1]) < 150) return false;
    const river = closestOnPolyline(body.x, body.y, RIVER);
    if (river.distance < RIVER_HALF + body.radius) {
      const dx = body.x - river.x;
      const dy = body.y - river.y;
      const length = Math.hypot(dx, dy) || 1;
      body.x = river.x + (dx / length) * (RIVER_HALF + body.radius);
      body.y = river.y + (dy / length) * (RIVER_HALF + body.radius);
      return true;
    }
    return false;
  }

  /** The closest point of the road network, and the two ends of the road it lies on. */
  function projectOnNetwork(x, y) {
    let best = null;
    for (const segment of segments) {
      const dx = segment.bx - segment.ax;
      const dy = segment.by - segment.ay;
      const length2 = dx * dx + dy * dy;
      let t = length2 === 0 ? 0 : ((x - segment.ax) * dx + (y - segment.ay) * dy) / length2;
      t = clamp(t, 0, 1);
      const px = segment.ax + dx * t;
      const py = segment.ay + dy * t;
      const d = Math.hypot(x - px, y - py);
      if (!best || d < best.distance) best = { distance: d, x: px, y: py, segment, t };
    }
    return best;
  }

  function roadRoute(from, to) {
    const toId = nearestNode(graph, to.x, to.y);
    const projection = projectOnNetwork(from.x, from.y);
    let best = null;
    for (const endpoint of [projection.segment.from, projection.segment.to]) {
      const ids = shortestPath(graph, endpoint, toId);
      let cost = 0;
      for (let i = 1; i < ids.length; i += 1) {
        const a = ROAD_NODES[ids[i - 1]];
        const b = ROAD_NODES[ids[i]];
        cost += Math.hypot(a[0] - b[0], a[1] - b[1]);
      }
      if (!best || cost < best.cost) best = { cost, ids };
    }
    const points = [{ x: from.x, y: from.y }];
    if (Math.hypot(from.x - projection.x, from.y - projection.y) > 18) {
      points.push({ x: projection.x, y: projection.y });
    }
    for (const id of best.ids) points.push({ x: ROAD_NODES[id][0], y: ROAD_NODES[id][1] });
    const last = points[points.length - 1];
    if (Math.hypot(to.x - last.x, to.y - last.y) > 18) points.push({ x: to.x, y: to.y });
    return points;
  }

  function updateRoute() {
    const quest = QUESTS[state.quests.index];
    const place = quest ? landmarkById(quest.place) : null;
    state.questPlace = quest ? quest.place : '';
    if (!place) {
      state.route = [];
      state.routeLength = 0;
      state.straightLine = 0;
      return;
    }
    const actor = player.inVehicle ? vehicle : player;
    state.route = roadRoute({ x: actor.x, y: actor.y }, place);
    state.routeLength = polylineLength(state.route);
    state.straightLine = Math.hypot(place.x - actor.x, place.y - actor.y);
  }

  function currentQuest() {
    return QUESTS[state.quests.index] || null;
  }

  function completeQuest() {
    const quest = currentQuest();
    if (!quest) return 0;
    state.quests.completed.push(quest.id);
    state.quests.dwell = 0;
    state.quests.banner = quest.done;
    state.quests.bannerSub = quest.detail;
    state.quests.bannerTime = 4.2;
    state.quests.index += 1;
    if (quest.id === 'light') state.beaconLit = true;
    if (state.quests.index >= QUESTS.length) {
      state.quests.finished = true;
      state.quests.banner = 'The Amber Road is lit';
      state.quests.bannerSub = 'Saltmere is open again. Ride on, courier.';
      state.quests.bannerTime = 8;
      return EVENT_QUEST | EVENT_FINISH;
    }
    return EVENT_QUEST;
  }

  /** Get in, get out, or act on the errand: the one button does all three. */
  function interact() {
    if (player.inVehicle) {
      player.inVehicle = false;
      vehicle.occupied = false;
      player.x = vehicle.x + 34;
      player.y = vehicle.y + 18;
      player.vx = 0;
      player.vy = 0;
      resolveCollisions(player);
      resolveWater(player);
      return EVENT_EXIT;
    }
    if (Math.hypot(player.x - vehicle.x, player.y - vehicle.y) < REACH.board) {
      player.inVehicle = true;
      vehicle.occupied = true;
      player.vx = 0;
      player.vy = 0;
      return EVENT_BOARD;
    }
    if (state.quests.inRange) return completeQuest();
    return EVENT_DENIED;
  }

  function addParticle(x, y, vx, vy, life, size, kind) {
    if (particles.length > 140) particles.shift();
    particles.push({ x, y, vx, vy, life, maxLife: life, size, kind });
  }

  function step(dt, control) {
    state.time += dt;
    const quest = currentQuest();
    const actor = player.inVehicle ? vehicle : player;

    if (player.inVehicle) {
      // The Saltrunner: throttle along its heading, steering with the left and right keys.
      const throttle = control.y;
      const steer = control.x;
      if (throttle > 0) vehicle.speed += VEHICLE.accel * throttle * dt;
      else if (throttle < 0) vehicle.speed -= VEHICLE.brake * -throttle * dt;
      vehicle.speed -= vehicle.speed * VEHICLE.drag * dt * (throttle === 0 ? 1 : 0.3);
      vehicle.speed = clamp(vehicle.speed, -120, VEHICLE.maxSpeed);
      const grip = clamp(Math.abs(vehicle.speed) / 90, 0, 1);
      vehicle.angle += steer * VEHICLE.turn * dt * grip * (vehicle.speed < -2 ? -1 : 1);
      vehicle.x += Math.cos(vehicle.angle) * vehicle.speed * dt;
      vehicle.y += Math.sin(vehicle.angle) * vehicle.speed * dt;
      vehicle.steam += dt;
      if (vehicle.steam > 0.22 && Math.abs(vehicle.speed) > 20) {
        vehicle.steam = 0;
        addParticle(vehicle.x - Math.cos(vehicle.angle) * 18, vehicle.y - Math.sin(vehicle.angle) * 18,
          -Math.cos(vehicle.angle) * 40 + (rng() - 0.5) * 20, -Math.sin(vehicle.angle) * 40 + (rng() - 0.5) * 20,
          1.1, 7 + rng() * 5, 'steam');
      }
      const bumped = resolveCollisions(vehicle);
      resolveWater(vehicle);
      if (bumped) vehicle.speed *= 0.55;
      player.x = vehicle.x;
      player.y = vehicle.y;
      player.facing = vehicle.angle;
      if (Math.abs(vehicle.speed) > 40 && rng.chance(0.5)) {
        addParticle(vehicle.x - Math.cos(vehicle.angle) * 22, vehicle.y - Math.sin(vehicle.angle) * 22,
          -Math.cos(vehicle.angle) * 30, -Math.sin(vehicle.angle) * 30, 0.6, 4 + rng() * 3, 'dust');
      }
      state.speed = Math.abs(vehicle.speed);
    } else {
      const speed = control.run ? PLAYER.run : PLAYER.walk;
      const targetX = control.x * speed;
      const targetY = control.y * speed;
      const smooth = 1 - Math.exp(-13 * dt);
      player.vx += (targetX - player.vx) * smooth;
      player.vy += (targetY - player.vy) * smooth;
      if (control.x === 0 && control.y === 0) {
        player.vx -= player.vx * Math.min(1, PLAYER.friction * dt);
        player.vy -= player.vy * Math.min(1, PLAYER.friction * dt);
      }
      player.x += player.vx * dt;
      player.y += player.vy * dt;
      const moving = Math.hypot(player.vx, player.vy);
      if (moving > 6) player.facing = Math.atan2(player.vy, player.vx);
      player.walkPhase += moving * dt * 0.06;
      state.speed = moving;
      player.stepTimer -= dt;
      if (moving > 24 && player.stepTimer <= 0) {
        player.stepTimer = control.run ? 0.24 : 0.36;
        addParticle(player.x, player.y + 8, -player.vx * 0.08, -player.vy * 0.08, 0.45, 3 + rng() * 2, 'dust');
      }
      resolveCollisions(player);
      resolveWater(player);
    }

    // Dust and steam fade.
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      if (p.life <= 0) particles.splice(i, 1);
    }

    // Where the player is, and what the ground there is like.
    const district = districtAt(actor.x, actor.y);
    state.district = district.id;
    state.districtName = district.name;
    state.onRoad = distanceToRoads(actor.x, actor.y, segments) < ROAD_WIDTH / 2;

    // The errand chain.
    state.quests.bannerTime = Math.max(0, state.quests.bannerTime - dt);
    if (quest) {
      const place = landmarkById(quest.place);
      const distance = Math.hypot(place.x - actor.x, place.y - actor.y);
      state.quests.distance = distance;
      if (distance < REACH.interact) {
        state.quests.inRange = true;
        state.quests.dwell += dt;
        if (state.quests.dwell >= REACH.dwell) completeQuest();
      } else {
        state.quests.inRange = false;
        state.quests.dwell = 0;
      }
    } else {
      state.quests.inRange = false;
      state.quests.distance = 0;
    }

    updateRoute();
    return 0;
  }

  function reset() {
    player.x = ROAD_NODES.market[0];
    player.y = ROAD_NODES.market[1] + 120;
    player.vx = 0;
    player.vy = 0;
    player.facing = -Math.PI / 2;
    player.inVehicle = false;
    vehicle.x = ROAD_NODES.dock[0] + 74;
    vehicle.y = ROAD_NODES.dock[1] + 40;
    vehicle.angle = -0.4;
    vehicle.speed = 0;
    vehicle.occupied = false;
    state.quests.index = 0;
    state.quests.completed = [];
    state.quests.dwell = 0;
    state.quests.banner = '';
    state.quests.bannerTime = 0;
    state.quests.finished = false;
    state.beaconLit = false;
    particles.length = 0;
    updateRoute();
  }

  updateRoute();
  return {
    state,
    step,
    reset,
    interact,
    completeQuest,
    landmarkById,
    currentQuest,
    updateRoute,
    districtAt,
    isWater: nearWater,
    roadRoute,
  };
}
