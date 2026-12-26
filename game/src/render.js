// Drawing only: the world, the player and the interface in, pixels out.
//
// The canvas fills the window and everything is drawn in CSS pixels. The world is seen from
// above with a little height on the buildings, so a street reads as a street and a tower
// reads as a tower. Everything is procedural: no image file is loaded, and nothing is
// fetched from the network.

import {
  CAMERA, DISTRICT_STYLE, DISTRICTS, FIELD, FONT, LANDMARKS, PALETTE, REACH, ROAD_EDGES,
  ROAD_NODES, ROAD_WIDTH, RIVER, RIVER_HALF, SEA, WORLD,
} from './config.js';

/** The district areas, as a table and as a list: the ground and the maps both want them. */
const DISTRICTS_AREAS = {};
for (const district of DISTRICTS) DISTRICTS_AREAS[district.id] = district;
const DISTRICTS_AREAS_LIST = DISTRICTS;

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';

const MINIMAP = { width: 330, height: 220, margin: 18 };
const PANEL_RADIUS = 10;

function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

/** A stable number in 0..1 from two whole numbers: the same place always looks the same. */
function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { width: FIELD.width, height: FIELD.height, scale: 1 };
  const fonts = new Map();
  let lastDistrict = '';
  let districtSince = 0;

  /** The last scene painted, so a resize can paint it again: resizing a canvas wipes it. */
  let lastScene = null;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    view.width = window.innerWidth;
    view.height = window.innerHeight;
    canvas.width = Math.round(view.width * ratio);
    canvas.height = Math.round(view.height * ratio);
    canvas.style.width = view.width + 'px';
    canvas.style.height = view.height + 'px';
    view.scale = ratio;
    if (lastScene) draw(lastScene.world, lastScene.camera, lastScene.screen, lastScene.ui);
  }

  function font(size, weight) {
    const key = size + '/' + (weight || 400);
    if (!fonts.has(key)) fonts.set(key, (weight ? weight + ' ' : '') + size + 'px ' + FONT);
    return fonts.get(key);
  }

  function text(value, x, y, size, color, align, weight) {
    ctx.font = font(size, weight);
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(value, x, y);
  }

  // ---- the world ----------------------------------------------------------

  function worldToScreen(x, y, camera) {
    return {
      x: (x - camera.x) * camera.zoom + view.width / 2,
      y: (y - camera.y) * camera.zoom + view.height / 2,
    };
  }

  function visibleBounds(camera) {
    const halfW = view.width / 2 / camera.zoom;
    const halfH = view.height / 2 / camera.zoom;
    return { x0: camera.x - halfW, y0: camera.y - halfH, x1: camera.x + halfW, y1: camera.y + halfH };
  }

  function drawGround(bounds, camera) {
    ctx.fillStyle = DISTRICT_STYLE.heath.ground;
    ctx.fillRect(0, 0, view.width, view.height);

    // District ground, each a different colour, each with its own texture.
    for (const district of DISTRICTS_AREAS_LIST) {
      const style = DISTRICT_STYLE[district.id];
      const topLeft = worldToScreen(district.x, district.y, camera);
      const w = district.w * camera.zoom;
      const h = district.h * camera.zoom;
      ctx.fillStyle = style.ground;
      ctx.fillRect(topLeft.x, topLeft.y, w, h);
      ctx.save();
      ctx.beginPath();
      ctx.rect(topLeft.x, topLeft.y, w, h);
      ctx.clip();
      drawGroundTexture(district.id, style, camera);
      ctx.restore();
    }

    // A soft seam along every district edge so the map reads as made of places.
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,244,214,0.07)';
    for (const district of DISTRICTS_AREAS_LIST) {
      const topLeft = worldToScreen(district.x, district.y, camera);
      ctx.strokeRect(topLeft.x, topLeft.y, district.w * camera.zoom, district.h * camera.zoom);
    }
  }

  /**
   * The texture of the ground under a district: salt ridges, woodland mottling, brick
   * courses, rock fields. The cells are anchored to world coordinates, so the ground does
   * not swim under the camera.
   */
  function drawGroundTexture(id, style, camera) {
    const bounds = visibleBounds(camera);
    const step = 44;
    const x0 = Math.floor(bounds.x0 / step) * step;
    const y0 = Math.floor(bounds.y0 / step) * step;
    const size = step * camera.zoom;
    for (let wx = x0; wx < bounds.x1 + step; wx += step) {
      for (let wy = y0; wy < bounds.y1 + step; wy += step) {
        const n = hash(wx / step, wy / step);
        const p = worldToScreen(wx, wy, camera);
        if (id === 'pan') {
          if (n > 0.58) {
            ctx.fillStyle = 'rgba(255,252,236,0.045)';
            ctx.fillRect(p.x, p.y, size * 0.9, Math.max(1, size * 0.16));
          }
          if (n > 0.9) {
            ctx.fillStyle = 'rgba(86,88,76,0.20)';
            ctx.fillRect(p.x + size * 0.2, p.y + size * 0.45, size * 0.5, size * 0.3);
          }
        } else if (id === 'grove') {
          if (n > 0.42) {
            ctx.fillStyle = 'rgba(14,34,18,0.15)';
            ctx.beginPath();
            ctx.arc(p.x + size * 0.5, p.y + size * 0.5, size * 0.46, 0, Math.PI * 2);
            ctx.fill();
          }
          if (n > 0.88) {
            ctx.fillStyle = 'rgba(150,200,130,0.10)';
            ctx.beginPath();
            ctx.arc(p.x + size * 0.32, p.y + size * 0.3, size * 0.22, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (id === 'kiln') {
          if (n > 0.58) {
            ctx.fillStyle = 'rgba(255,168,104,0.05)';
            ctx.fillRect(p.x, p.y, size * 0.8, size * 0.3);
          }
          if (n > 0.88) {
            ctx.fillStyle = 'rgba(28,16,10,0.24)';
            ctx.fillRect(p.x + size * 0.12, p.y + size * 0.12, size * 0.34, size * 0.34);
          }
        } else if (id === 'cairn') {
          if (n > 0.5) {
            ctx.fillStyle = 'rgba(214,208,228,0.07)';
            ctx.fillRect(p.x, p.y + size * 0.35, size * 0.62, size * 0.2);
          }
          if (n > 0.86) {
            ctx.fillStyle = 'rgba(18,16,26,0.22)';
            ctx.beginPath();
            ctx.arc(p.x + size * 0.5, p.y + size * 0.5, size * 0.3, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (id === 'harbour') {
          if (n > 0.5) {
            ctx.fillStyle = 'rgba(140,190,205,0.035)';
            ctx.fillRect(p.x, p.y, size * 0.85, size * 0.85);
          }
          if (n > 0.9) {
            ctx.fillStyle = 'rgba(10,24,30,0.24)';
            ctx.fillRect(p.x, p.y + size * 0.2, size * 0.7, size * 0.12);
          }
        } else {
          if (n > 0.58) {
            ctx.fillStyle = 'rgba(255,250,225,0.03)';
            ctx.fillRect(p.x, p.y, size * 0.7, size * 0.7);
          }
          if (n > 0.9) {
            ctx.fillStyle = 'rgba(26,24,16,0.20)';
            ctx.fillRect(p.x + size * 0.3, p.y + size * 0.3, size * 0.4, size * 0.4);
          }
        }
      }
    }
  }

  function drawSea(camera, time) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(worldToScreen(SEA[0][0], SEA[0][1], camera).x, worldToScreen(SEA[0][0], SEA[0][1], camera).y);
    for (const point of SEA.slice(1)) {
      const p = worldToScreen(point[0], point[1], camera);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = PALETTE.water;
    ctx.fill();
    ctx.clip();
    const bounds = visibleBounds(camera);
    for (let i = 0; i < 26; i += 1) {
      const wx = bounds.x0 + ((i * 397) % (bounds.x1 - bounds.x0));
      const wy = bounds.y0 + ((i * 223) % (bounds.y1 - bounds.y0));
      const p = worldToScreen(wx, wy, camera);
      const wave = Math.sin(time * 1.4 + i) * 3;
      ctx.strokeStyle = 'rgba(120,200,220,0.16)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y + wave);
      ctx.lineTo(p.x + 26 * camera.zoom, p.y + wave);
      ctx.stroke();
    }
    ctx.restore();

    // The Withe.
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const first = worldToScreen(RIVER[0][0], RIVER[0][1], camera);
    ctx.moveTo(first.x, first.y);
    for (const point of RIVER.slice(1)) {
      const p = worldToScreen(point[0], point[1], camera);
      ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = PALETTE.waterDeep;
    ctx.lineWidth = (RIVER_HALF * 2 + 10) * camera.zoom;
    ctx.stroke();
    ctx.strokeStyle = PALETTE.water;
    ctx.lineWidth = RIVER_HALF * 2 * camera.zoom;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120,200,220,0.14)';
    ctx.lineWidth = Math.max(1, 3 * camera.zoom);
    ctx.stroke();
  }

  function drawRoads(camera) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const pass of [0, 1]) {
      ctx.beginPath();
      for (const [from, to] of ROAD_EDGES) {
        const a = ROAD_NODES[from];
        const b = ROAD_NODES[to];
        const pa = worldToScreen(a[0], a[1], camera);
        const pb = worldToScreen(b[0], b[1], camera);
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
      }
      ctx.strokeStyle = pass === 0 ? PALETTE.roadEdge : PALETTE.road;
      ctx.lineWidth = (pass === 0 ? ROAD_WIDTH + 9 : ROAD_WIDTH) * camera.zoom;
      ctx.stroke();
    }
    // Centre dashes: the road somebody built and keeps up.
    ctx.strokeStyle = PALETTE.roadDash;
    ctx.lineWidth = Math.max(1, 2 * camera.zoom);
    ctx.setLineDash([16 * camera.zoom, 20 * camera.zoom]);
    ctx.beginPath();
    for (const [from, to] of ROAD_EDGES) {
      const a = ROAD_NODES[from];
      const b = ROAD_NODES[to];
      const pa = worldToScreen(a[0], a[1], camera);
      const pb = worldToScreen(b[0], b[1], camera);
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawRoute(camera, state, time) {
    const route = state.route;
    if (!route || route.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const first = worldToScreen(route[0].x, route[0].y, camera);
    ctx.moveTo(first.x, first.y);
    for (const point of route.slice(1)) {
      const p = worldToScreen(point.x, point.y, camera);
      ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = 'rgba(240,182,74,0.16)';
    ctx.lineWidth = 13 * camera.zoom;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(240,182,74,0.55)';
    ctx.lineWidth = 3.4 * camera.zoom;
    ctx.setLineDash([14 * camera.zoom, 12 * camera.zoom]);
    ctx.lineDashOffset = -time * 34 * camera.zoom;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  function drawBuilding(building, camera) {
    const base = worldToScreen(building.x, building.y, camera);
    const w = building.w * camera.zoom;
    const h = building.h * camera.zoom;
    const height = building.height * camera.zoom;
    const roofY = base.y - height;
    // Shadow on the ground.
    ctx.fillStyle = PALETTE.shadow;
    ctx.fillRect(base.x + 4 * camera.zoom, base.y + 4 * camera.zoom, w, h);
    // The wall in shadow: the side of the block that faces the viewer.
    ctx.fillStyle = building.wall;
    ctx.fillRect(base.x, base.y + h - height, w, height);
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.fillRect(base.x, base.y + h - Math.max(1, 4 * camera.zoom), w, Math.max(1, 4 * camera.zoom));
    // The roof.
    ctx.fillStyle = building.roof;
    ctx.fillRect(base.x, roofY, w, h);
    // A ridge along the roof, so a roof is not a blank square.
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(base.x, roofY + h * 0.40, w, Math.max(1, 2 * camera.zoom));
    // The eave catches the light.
    ctx.fillStyle = 'rgba(255,244,214,0.16)';
    ctx.fillRect(base.x, roofY, w, Math.max(1, 2 * camera.zoom));
    ctx.fillRect(base.x, roofY, Math.max(1, 2 * camera.zoom), h);
    ctx.strokeStyle = 'rgba(0,0,0,0.32)';
    ctx.lineWidth = Math.max(0.6, camera.zoom);
    ctx.strokeRect(base.x, roofY, w, h);
    if (building.kind === 'kiln') {
      ctx.fillStyle = 'rgba(255,190,120,0.5)';
      ctx.fillRect(base.x + w * 0.2, roofY + h * 0.2, w * 0.2, h * 0.2);
    } else if (building.kind === 'tank') {
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.arc(base.x + w / 2, roofY + h / 2, Math.min(w, h) * 0.3, 0, Math.PI * 2);
      ctx.stroke();
    } else if (building.kind === 'crane') {
      ctx.strokeStyle = '#d8b45c';
      ctx.lineWidth = Math.max(1, 2.5 * camera.zoom);
      ctx.beginPath();
      ctx.moveTo(base.x + w * 0.5, roofY);
      ctx.lineTo(base.x + w * 1.3, roofY - height * 0.5);
      ctx.stroke();
    } else if (building.detail === 1 && camera.zoom > 0.55) {
      ctx.fillStyle = 'rgba(255,236,190,0.5)';
      for (let i = 0; i < 3; i += 1) {
        ctx.fillRect(base.x + w * (0.18 + i * 0.26), roofY + h * 0.22, Math.max(1, 4 * camera.zoom), Math.max(1, 4 * camera.zoom));
      }
    }
  }

  function drawProp(prop, camera) {
    const p = worldToScreen(prop.x, prop.y, camera);
    const size = prop.size * camera.zoom;
    if (prop.kind === 'tree') {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(p.x + 2, p.y + 3, size * 11, size * 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2c4a2c';
      ctx.beginPath();
      ctx.arc(p.x, p.y - size * 7, size * 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3d6538';
      ctx.beginPath();
      ctx.arc(p.x - size * 2.5, p.y - size * 10, size * 6.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (prop.kind === 'rock' || prop.kind === 'cairnstone') {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(p.x + 2, p.y + 2, size * 7, size * 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = prop.kind === 'cairnstone' ? '#6d6880' : '#6b6a60';
      ctx.beginPath();
      ctx.arc(p.x, p.y - size * 3, size * 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.13)';
      ctx.beginPath();
      ctx.arc(p.x - size * 2, p.y - size * 5, size * 2.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (prop.kind === 'crystal') {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.ellipse(p.x + 2, p.y + 2, size * 6, size * 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d8d2b8';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - size * 11);
      ctx.lineTo(p.x + size * 4, p.y);
      ctx.lineTo(p.x - size * 4, p.y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - size * 11);
      ctx.lineTo(p.x + size * 1.5, p.y - size * 2);
      ctx.lineTo(p.x - size * 1.5, p.y - size * 2);
      ctx.closePath();
      ctx.fill();
    } else if (prop.kind === 'crate') {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(p.x - size * 6 + 2, p.y - size * 4 + 2, size * 12, size * 9);
      ctx.fillStyle = '#8a6a41';
      ctx.fillRect(p.x - size * 6, p.y - size * 5, size * 12, size * 9);
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 1;
      ctx.strokeRect(p.x - size * 6, p.y - size * 5, size * 12, size * 9);
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(p.x + 2, p.y + 1, size * 6, size * 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7d5a3c';
      ctx.beginPath();
      ctx.arc(p.x, p.y - size * 3, size * 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  function drawLamp(lamp, camera, time) {
    const p = worldToScreen(lamp.x, lamp.y, camera);
    if (lamp.pier) {
      ctx.fillStyle = '#5b4530';
      ctx.fillRect(p.x - 3 * camera.zoom, p.y - 12 * camera.zoom, 6 * camera.zoom, 14 * camera.zoom);
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.fillRect(p.x - 3 * camera.zoom, p.y - 12 * camera.zoom, 2 * camera.zoom, 14 * camera.zoom);
      return;
    }
    const flicker = 0.75 + 0.25 * Math.sin(time * 6 + lamp.seed);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(p.x + 2, p.y + 1, 5 * camera.zoom, 3 * camera.zoom, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4a4238';
    ctx.fillRect(p.x - 1.2 * camera.zoom, p.y - 13 * camera.zoom, 2.4 * camera.zoom, 13 * camera.zoom);
    ctx.fillStyle = 'rgba(255,214,140,' + (0.5 * flicker) + ')';
    ctx.beginPath();
    ctx.arc(p.x, p.y - 15 * camera.zoom, 3.2 * camera.zoom, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawLandmark(landmark, camera, state, time) {
    const p = worldToScreen(landmark.x, landmark.y, camera);
    const z = camera.zoom;
    if (landmark.kind === 'lighthouse') drawLighthouse(p, z, state.beaconLit, time);
    else if (landmark.kind === 'market') drawMarket(p, z, time);
    else if (landmark.kind === 'refinery') drawRefinery(p, z, time);
    else if (landmark.kind === 'tower') drawTower(p, z, time);
    else if (landmark.kind === 'bridge') drawBridge(p, z);
    else if (landmark.kind === 'kiln') drawGlasskiln(p, z, time);
    else drawGate(p, z);
  }

  function drawLighthouse(p, z, lit, time) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(p.x + 6 * z, p.y + 4 * z, 34 * z, 16 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#b9b4a6';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 30 * z, 15 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tower.
    const top = p.y - 96 * z;
    ctx.fillStyle = '#e6e0d2';
    ctx.beginPath();
    ctx.moveTo(p.x - 12 * z, p.y - 2 * z);
    ctx.lineTo(p.x - 8 * z, top);
    ctx.lineTo(p.x + 8 * z, top);
    ctx.lineTo(p.x + 12 * z, p.y - 2 * z);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#b1442f';
    ctx.fillRect(p.x - 11 * z, p.y - 42 * z, 22 * z, 14 * z);
    ctx.fillRect(p.x - 10 * z, p.y - 74 * z, 20 * z, 12 * z);
    // Lamp room.
    ctx.fillStyle = '#3a4048';
    ctx.fillRect(p.x - 10 * z, top - 12 * z, 20 * z, 13 * z);
    if (lit) {
      const pulse = 0.7 + 0.3 * Math.sin(time * 2.4);
      ctx.fillStyle = 'rgba(255,226,150,' + pulse + ')';
      ctx.fillRect(p.x - 8 * z, top - 11 * z, 16 * z, 11 * z);
      ctx.fillStyle = 'rgba(255,214,120,0.16)';
      ctx.beginPath();
      ctx.arc(p.x, top - 5 * z, 46 * z, 0, Math.PI * 2);
      ctx.fill();
      // The beam over the water.
      ctx.save();
      ctx.translate(p.x, top - 5 * z);
      ctx.rotate(time * 0.5);
      ctx.fillStyle = 'rgba(255,226,160,0.13)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(300 * z, -26 * z);
      ctx.lineTo(300 * z, 26 * z);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = '#59606a';
      ctx.fillRect(p.x - 8 * z, top - 11 * z, 16 * z, 11 * z);
    }
  }

  function drawMarket(p, z, time) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(p.x + 4 * z, p.y + 4 * z, 76 * z, 34 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4d4437';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 72 * z, 32 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    const stalls = [
      [-46, -16, '#b1442f', '#e8dcc2'], [-8, -26, '#2f6f8a', '#e8dcc2'], [30, -14, '#4d7a3c', '#e8dcc2'],
      [-34, 16, '#8a5aa0', '#e8dcc2'], [4, 20, '#c08a2c', '#e8dcc2'], [40, 14, '#2f6f8a', '#e8dcc2'],
    ];
    for (const [ox, oy, colour, stripe] of stalls) {
      const x = p.x + ox * z;
      const y = p.y + oy * z;
      ctx.fillStyle = colour;
      ctx.fillRect(x - 13 * z, y - 9 * z, 26 * z, 18 * z);
      ctx.fillStyle = stripe;
      for (let i = 0; i < 3; i += 1) ctx.fillRect(x - 13 * z + i * 9 * z, y - 9 * z, 4 * z, 18 * z);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(x - 13 * z, y + 6 * z, 26 * z, 3 * z);
    }
    // The well in the middle, with its lantern.
    ctx.fillStyle = '#7b7161';
    ctx.beginPath();
    ctx.arc(p.x, p.y + 2 * z, 13 * z, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3d3a33';
    ctx.beginPath();
    ctx.arc(p.x, p.y + 2 * z, 8 * z, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c9a24a';
    ctx.fillRect(p.x - 1 * z, p.y - 40 * z, 2 * z, 30 * z);
    ctx.fillStyle = 'rgba(255,214,140,0.75)';
    ctx.beginPath();
    ctx.arc(p.x, p.y - 42 * z, 5 * z, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawRefinery(p, z, time) {
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    ctx.beginPath();
    ctx.ellipse(p.x + 5 * z, p.y + 5 * z, 82 * z, 40 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#575249';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 78 * z, 37 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tanks.
    const tanks = [[-40, -8, 22], [0, -14, 28], [40, -4, 20]];
    for (const [ox, oy, r] of tanks) {
      const x = p.x + ox * z;
      const y = p.y + oy * z;
      ctx.fillStyle = '#8e8577';
      ctx.beginPath();
      ctx.arc(x, y, r * z, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#a9a08e';
      ctx.beginPath();
      ctx.arc(x, y - r * 0.25 * z, r * 0.8 * z, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 1.4 * z;
      ctx.beginPath();
      ctx.arc(x, y, r * z, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Stacks, breathing smoke.
    for (const [ox, oy, h] of [[-14, 22, 66], [22, 26, 52]]) {
      const x = p.x + ox * z;
      const y = p.y + oy * z;
      ctx.fillStyle = '#6b5f50';
      ctx.fillRect(x - 6 * z, y - h * z, 12 * z, h * z);
      ctx.fillStyle = '#c1492f';
      ctx.fillRect(x - 6 * z, y - h * z, 12 * z, 7 * z);
      for (let i = 0; i < 4; i += 1) {
        const t = (time * 0.35 + i * 0.25) % 1;
        ctx.fillStyle = 'rgba(200,200,205,' + (0.22 * (1 - t)) + ')';
        ctx.beginPath();
        ctx.arc(x + t * 26 * z, y - h * z - t * 52 * z, (5 + t * 14) * z, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawTower(p, z, time) {
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    ctx.beginPath();
    ctx.ellipse(p.x + 5 * z, p.y + 4 * z, 34 * z, 17 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4a4a58';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 30 * z, 15 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    const top = p.y - 104 * z;
    ctx.strokeStyle = '#8d8ba0';
    ctx.lineWidth = 2.6 * z;
    ctx.beginPath();
    ctx.moveTo(p.x - 20 * z, p.y);
    ctx.lineTo(p.x - 5 * z, top);
    ctx.moveTo(p.x + 20 * z, p.y);
    ctx.lineTo(p.x + 5 * z, top);
    ctx.stroke();
    ctx.lineWidth = 1.5 * z;
    for (let i = 0; i < 6; i += 1) {
      const t = i / 6;
      const y = p.y + (top - p.y) * t;
      const half = 20 - 15 * t;
      ctx.beginPath();
      ctx.moveTo(p.x - half * z, y);
      ctx.lineTo(p.x + half * z, y);
      ctx.moveTo(p.x - half * z, y);
      ctx.lineTo(p.x + (half - 5) * z, y - 14 * z);
      ctx.moveTo(p.x + half * z, y);
      ctx.lineTo(p.x - (half - 5) * z, y - 14 * z);
      ctx.stroke();
    }
    const blink = (time % 1.6) < 0.5;
    ctx.fillStyle = blink ? '#ff6a52' : 'rgba(120,60,50,0.6)';
    ctx.beginPath();
    ctx.arc(p.x, top - 6 * z, 5 * z, 0, Math.PI * 2);
    ctx.fill();
    if (blink) {
      ctx.fillStyle = 'rgba(255,106,82,0.18)';
      ctx.beginPath();
      ctx.arc(p.x, top - 6 * z, 22 * z, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBridge(p, z) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(0.594);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(-118 * z, -16 * z + 6 * z, 236 * z, 32 * z);
    ctx.fillStyle = '#6a6152';
    ctx.fillRect(-118 * z, -16 * z, 236 * z, 32 * z);
    ctx.fillStyle = '#8a8270';
    ctx.fillRect(-118 * z, -16 * z, 236 * z, 10 * z);
    ctx.fillStyle = '#4d483d';
    for (let i = -5; i <= 5; i += 1) ctx.fillRect(i * 21 * z - 1.6 * z, -18 * z, 3.2 * z, 36 * z);
    ctx.fillStyle = '#d2c9aa';
    ctx.fillRect(-118 * z, -1 * z, 236 * z, 2.4 * z);
    // The two stone pylon towers that carry it over the Withe.
    ctx.fillStyle = '#7d7461';
    ctx.fillRect(-118 * z, -19 * z, 13 * z, 38 * z);
    ctx.fillRect(105 * z, -19 * z, 13 * z, 38 * z);
    ctx.fillStyle = '#968c76';
    ctx.fillRect(-118 * z, -19 * z, 13 * z, 8 * z);
    ctx.fillRect(105 * z, -19 * z, 13 * z, 8 * z);
    ctx.restore();
  }

  function drawGlasskiln(p, z, time) {
    ctx.fillStyle = 'rgba(0,0,0,0.24)';
    ctx.beginPath();
    ctx.ellipse(p.x + 4 * z, p.y + 4 * z, 62 * z, 30 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3d4a38';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 58 * z, 28 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const [ox, oy, r] of [[-28, -6, 20], [4, -10, 25], [34, -2, 17]]) {
      const x = p.x + ox * z;
      const y = p.y + oy * z;
      ctx.fillStyle = 'rgba(255,190,110,0.16)';
      ctx.beginPath();
      ctx.arc(x, y, r * z, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#9fc6a6';
      ctx.lineWidth = 2 * z;
      ctx.beginPath();
      ctx.arc(x, y, r * z, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,220,150,0.55)';
      ctx.lineWidth = 1.2 * z;
      for (let i = 0; i < 4; i += 1) {
        const a = (i / 4) * Math.PI;
        ctx.beginPath();
        ctx.moveTo(x - Math.cos(a) * r * z, y - Math.sin(a) * r * z);
        ctx.lineTo(x + Math.cos(a) * r * z, y + Math.sin(a) * r * z);
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#6b5f50';
    ctx.fillRect(p.x + 44 * z, p.y - 52 * z, 9 * z, 46 * z);
  }

  function drawGate(p, z) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(p.x + 4 * z, p.y + 4 * z, 60 * z, 22 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6f6754';
    ctx.fillRect(p.x - 56 * z, p.y - 58 * z, 22 * z, 58 * z);
    ctx.fillRect(p.x + 34 * z, p.y - 58 * z, 22 * z, 58 * z);
    ctx.fillStyle = '#8a8069';
    ctx.fillRect(p.x - 56 * z, p.y - 58 * z, 22 * z, 8 * z);
    ctx.fillRect(p.x + 34 * z, p.y - 58 * z, 22 * z, 8 * z);
    ctx.fillStyle = '#5f5847';
    ctx.fillRect(p.x - 36 * z, p.y - 40 * z, 72 * z, 12 * z);
    ctx.fillStyle = 'rgba(240,182,74,0.85)';
    ctx.fillRect(p.x - 36 * z, p.y - 40 * z, 72 * z, 3 * z);
  }

  function drawPlayer(player, camera, state) {
    const p = worldToScreen(player.x, player.y, camera);
    const z = camera.zoom;
    const bob = Math.sin(player.walkPhase) * 1.6 * z;
    // A little pool of lamplight, so the courier is never lost in the town.
    ctx.fillStyle = 'rgba(255,236,190,0.09)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 24 * z, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(p.x + 2 * z, p.y + 7 * z, 14 * z, 7 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(p.x, p.y + bob);
    ctx.rotate(player.facing);
    // Cloak.
    ctx.fillStyle = '#203c50';
    ctx.beginPath();
    ctx.ellipse(0, 0, 14 * z, 11.5 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#33607f';
    ctx.beginPath();
    ctx.ellipse(-1 * z, -1.5 * z, 10.5 * z, 8.5 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(8,12,16,0.75)';
    ctx.lineWidth = 1.6 * z;
    ctx.beginPath();
    ctx.ellipse(0, 0, 14 * z, 11.5 * z, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Shoulder bag.
    ctx.fillStyle = '#8a5a2c';
    ctx.fillRect(-12 * z, 3 * z, 9 * z, 8 * z);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(-12 * z, 3 * z, 9 * z, 2 * z);
    // Head and the brim of the cap: the direction the courier faces.
    ctx.fillStyle = '#e8c9a0';
    ctx.beginPath();
    ctx.arc(4 * z, 0, 7.6 * z, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#b1442f';
    ctx.beginPath();
    ctx.arc(4 * z, 0, 7.6 * z, -0.95, 0.95);
    ctx.fill();
    ctx.fillStyle = '#7d3122';
    ctx.beginPath();
    ctx.ellipse(5 * z, 0, 4.2 * z, 6.6 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.arc(2 * z, -3 * z, 2.4 * z, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawVehicle(vehicle, camera, state, time) {
    const p = worldToScreen(vehicle.x, vehicle.y, camera);
    const z = camera.zoom;
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.ellipse(p.x + 3 * z, p.y + 5 * z, 31 * z, 17 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(vehicle.angle);
    // Wheels.
    ctx.fillStyle = '#231f1a';
    ctx.fillRect(-29 * z, -21 * z, 15 * z, 8 * z);
    ctx.fillRect(-29 * z, 13 * z, 15 * z, 8 * z);
    ctx.fillRect(13 * z, -21 * z, 15 * z, 8 * z);
    ctx.fillRect(13 * z, 13 * z, 15 * z, 8 * z);
    // Body.
    ctx.fillStyle = '#5d3f26';
    ctx.fillRect(-31 * z, -14 * z, 62 * z, 28 * z);
    ctx.fillStyle = '#8a613a';
    ctx.fillRect(-31 * z, -14 * z, 62 * z, 9 * z);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(-31 * z, 8 * z, 62 * z, 6 * z);
    // Canvas roof in stripes.
    ctx.fillStyle = '#ded3b8';
    ctx.fillRect(-18 * z, -12 * z, 32 * z, 24 * z);
    ctx.fillStyle = '#b1442f';
    for (let i = 0; i < 3; i += 1) ctx.fillRect(-18 * z + i * 11 * z, -12 * z, 4 * z, 24 * z);
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(-18 * z, -12 * z, 32 * z, 24 * z);
    // Chimney and lamp.
    ctx.fillStyle = '#4a4238';
    ctx.fillRect(-26 * z, -7 * z, 7 * z, 13 * z);
    ctx.fillStyle = '#ffd88a';
    ctx.beginPath();
    ctx.arc(30 * z, 0, 4.4 * z, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,216,138,0.18)';
    ctx.beginPath();
    ctx.arc(30 * z, 0, 12 * z, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Steam from the chimney.
    for (let i = 0; i < 3; i += 1) {
      const t = (time * 0.5 + i * 0.33) % 1;
      const bx = p.x - Math.cos(vehicle.angle) * 20 * z;
      const by = p.y - Math.sin(vehicle.angle) * 20 * z;
      ctx.fillStyle = 'rgba(220,225,230,' + (0.3 * (1 - t)) + ')';
      ctx.beginPath();
      ctx.arc(bx - Math.cos(vehicle.angle) * t * 26 * z, by - Math.sin(vehicle.angle) * t * 26 * z, (4 + t * 12) * z, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawObjectiveArrow(state, camera, time) {
    const quest = state.quests;
    if (!state.route || state.route.length < 2 || quest.finished) return;
    const actor = state.player.inVehicle ? state.vehicle : state.player;
    const place = LANDMARKS.find((l) => l.id === (state.questPlace || ''));
    let target = null;
    if (place) target = place;
    else {
      const last = state.route[state.route.length - 1];
      target = last;
    }
    const dx = target.x - actor.x;
    const dy = target.y - actor.y;
    const angle = Math.atan2(dy, dx);
    const p = worldToScreen(actor.x, actor.y, camera);
    const distance = 62 * camera.zoom;
    const x = p.x + Math.cos(angle) * distance;
    const y = p.y + Math.sin(angle) * distance;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    const pulse = 0.72 + 0.28 * Math.sin(time * 5);
    ctx.fillStyle = 'rgba(240,182,74,' + (0.9 * pulse) + ')';
    ctx.beginPath();
    ctx.moveTo(11 * camera.zoom, 0);
    ctx.lineTo(-6 * camera.zoom, 7 * camera.zoom);
    ctx.lineTo(-2 * camera.zoom, 0);
    ctx.lineTo(-6 * camera.zoom, -7 * camera.zoom);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawParticles(state, camera) {
    for (const p of state.particles) {
      const s = worldToScreen(p.x, p.y, camera);
      const fade = p.life / p.maxLife;
      if (p.kind === 'steam') {
        ctx.fillStyle = 'rgba(225,230,235,' + (0.35 * fade) + ')';
        ctx.beginPath();
        ctx.arc(s.x, s.y, p.size * camera.zoom * (2 - fade), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(190,175,145,' + (0.28 * fade) + ')';
        ctx.beginPath();
        ctx.arc(s.x, s.y, p.size * camera.zoom * fade, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // ---- the interface ------------------------------------------------------

  function panel(x, y, w, h, alpha) {
    ctx.fillStyle = PALETTE.panel;
    roundRect(ctx, x, y, w, h, PANEL_RADIUS);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.stroke();
    if (alpha) {
      ctx.fillStyle = alpha;
      roundRect(ctx, x, y, 3, h, 2);
      ctx.fill();
    }
  }

  function drawQuestPanel(state, world) {
    const x = 18;
    const y = 18;
    const w = 330;
    const h = 118;
    panel(x, y, w, h, PALETTE.gold);
    text('THE AMBER ROAD', x + 16, y + 26, 13, PALETTE.gold, 'left', 700);
    const quest = world.currentQuest();
    if (quest) {
      const done = state.quests.completed.length;
      text('ERRAND ' + (done + 1) + ' / 3', x + w - 16, y + 26, 12, PALETTE.muted, 'right', 700);
      text(quest.title, x + 16, y + 52, 17, PALETTE.text, 'left', 700);
      text(quest.detail, x + 16, y + 70, 12, PALETTE.muted, 'left');
      const metres = Math.round(state.routeLength);
      ctx.font = font(24, 700);
      const metresWidth = ctx.measureText(metres + ' m').width;
      text(metres + ' m', x + 16, y + 101, 24, PALETTE.gold, 'left', 700);
      text('by road', x + 22 + metresWidth, y + 101, 12, PALETTE.muted, 'left');
      text(Math.round(state.straightLine) + ' m as the crow flies', x + w - 16, y + 101, 11, PALETTE.muted, 'right');
      // The dwell ring while the errand is within reach.
      if (state.quests.inRange) {
        const progress = Math.min(1, state.quests.dwell / REACH.dwell);
        ctx.strokeStyle = PALETTE.green;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x + w - 34, y + h - 34, 15, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
        ctx.stroke();
        text('IN REACH', x + w - 34, y + h - 12, 10, PALETTE.green, 'center', 700);
      }
    } else {
      text('The road is open.', x + 16, y + 52, 17, PALETTE.text, 'left', 700);
      text('Ride Saltmere as you please.', x + 16, y + 72, 12, PALETTE.muted, 'left');
    }
  }

  function drawMinimap(state, world, camera) {
    const w = MINIMAP.width;
    const h = MINIMAP.height;
    const x = view.width - w - MINIMAP.margin;
    const y = MINIMAP.margin;
    panel(x, y, w, h);
    text('SALTMERE', x + 12, y + 19, 11, PALETTE.muted, 'left', 700);
    text(state.districtName, x + w - 12, y + 19, 11, PALETTE.gold, 'right', 700);

    const inner = { x: x + 8, y: y + 26, w: w - 16, h: h - 34 };
    const scale = Math.min(inner.w / WORLD.width, inner.h / WORLD.height);
    const mapX = inner.x + (inner.w - WORLD.width * scale) / 2;
    const mapY = inner.y + (inner.h - WORLD.height * scale) / 2;
    const toMap = (wx, wy) => ({ x: mapX + wx * scale, y: mapY + wy * scale });

    ctx.save();
    roundRect(ctx, inner.x, inner.y, inner.w, inner.h, 6);
    ctx.clip();
    ctx.fillStyle = DISTRICT_STYLE.heath.ground;
    ctx.fillRect(inner.x, inner.y, inner.w, inner.h);
    for (const district of DISTRICTS_AREAS_LIST) {
      const p = toMap(district.x, district.y);
      ctx.fillStyle = DISTRICT_STYLE[district.id].ground;
      ctx.fillRect(p.x, p.y, district.w * scale, district.h * scale);
    }
    // Sea and river.
    ctx.fillStyle = PALETTE.water;
    ctx.beginPath();
    const sea0 = toMap(SEA[0][0], SEA[0][1]);
    ctx.moveTo(sea0.x, sea0.y);
    for (const point of SEA.slice(1)) {
      const p = toMap(point[0], point[1]);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = PALETTE.water;
    ctx.lineWidth = RIVER_HALF * 2 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const river0 = toMap(RIVER[0][0], RIVER[0][1]);
    ctx.moveTo(river0.x, river0.y);
    for (const point of RIVER.slice(1)) {
      const p = toMap(point[0], point[1]);
      ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    // The town itself: every building as a mark on the map.
    ctx.fillStyle = 'rgba(236,228,206,0.22)';
    for (const building of state.buildings) {
      const p = toMap(building.x, building.y);
      ctx.fillRect(p.x, p.y, Math.max(1, building.w * scale), Math.max(1, building.h * scale));
    }
    // Roads.
    ctx.strokeStyle = 'rgba(226,214,186,0.30)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (const [from, to] of ROAD_EDGES) {
      const a = toMap(ROAD_NODES[from][0], ROAD_NODES[from][1]);
      const b = toMap(ROAD_NODES[to][0], ROAD_NODES[to][1]);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    // Landmarks.
    for (const landmark of LANDMARKS) {
      const p = toMap(landmark.x, landmark.y);
      ctx.fillStyle = 'rgba(240,182,74,0.95)';
      ctx.fillRect(p.x - 2.5, p.y - 2.5, 5, 5);
    }
    // The route.
    if (state.route && state.route.length > 1) {
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      const r0 = toMap(state.route[0].x, state.route[0].y);
      ctx.moveTo(r0.x, r0.y);
      for (const point of state.route.slice(1)) {
        const p = toMap(point.x, point.y);
        ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
      const last = state.route[state.route.length - 1];
      const lp = toMap(last.x, last.y);
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, 5.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    // A veil over the little map, so it reads as a map and not as a flag.
    ctx.fillStyle = 'rgba(9,13,17,0.42)';
    ctx.fillRect(inner.x, inner.y, inner.w, inner.h);
    // The camera's view of the world.
    const bounds = visibleBounds(camera);
    const tl = toMap(bounds.x0, bounds.y0);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(tl.x, tl.y, (bounds.x1 - bounds.x0) * scale, (bounds.y1 - bounds.y0) * scale);
    // The player.
    const actor = state.player.inVehicle ? state.vehicle : state.player;
    const pp = toMap(actor.x, actor.y);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  function drawControls(state) {
    const lines = [
      'WASD / arrows  walk & drive      E  board or leave the hauler',
      'SHIFT  run on foot      M  map      SPACE  act      ESC  pause',
    ];
    const w = 560;
    const h = 46;
    const x = 18;
    const y = view.height - h - 16;
    panel(x, y, w, h);
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], x + 14, y + 20 + i * 16, 11, PALETTE.muted, 'left');
    }
  }

  function drawRidingPanel(state) {
    const w = 210;
    const h = 54;
    const x = view.width - w - 18;
    const y = view.height - h - 16;
    panel(x, y, w, h, state.player.inVehicle ? PALETTE.gold : null);
    text(state.player.inVehicle ? 'RIDING' : 'ON FOOT', x + 14, y + 21, 12, PALETTE.muted, 'left', 700);
    const speed = Math.round(state.speed * 0.42);
    text(state.player.inVehicle ? 'the Saltrunner' : 'courier on foot', x + 14, y + 42, 14, PALETTE.text, 'left', 700);
    text(speed + ' kph', x + w - 14, y + 42, 14, PALETTE.gold, 'right', 700);
  }

  function drawBanner(state, time) {
    if (state.quests.bannerTime <= 0) return;
    const fade = Math.min(1, state.quests.bannerTime / 0.8);
    const w = 520;
    const h = 74;
    const x = (view.width - w) / 2;
    const y = 96;
    ctx.globalAlpha = fade;
    panel(x, y, w, h, PALETTE.gold);
    text(state.quests.banner, x + w / 2, y + 34, 24, PALETTE.text, 'center', 700);
    text(state.quests.bannerSub, x + w / 2, y + 56, 13, PALETTE.muted, 'center');
    ctx.globalAlpha = 1;
  }

  function drawDistrictBanner(state, time) {
    if (state.district !== lastDistrict) {
      lastDistrict = state.district;
      districtSince = time;
    }
    const age = time - districtSince;
    if (age > 3 || age < 0) return;
    const fade = age < 0.4 ? age / 0.4 : Math.max(0, 1 - (age - 0.4) / 2.6);
    ctx.globalAlpha = fade;
    text(state.districtName.toUpperCase(), view.width / 2, 96, 40, 'rgba(255,248,232,0.92)', 'center', 700);
    ctx.globalAlpha = 1;
  }

  function drawTitle(state, time) {
    ctx.fillStyle = 'rgba(8,11,14,0.55)';
    ctx.fillRect(0, 0, view.width, view.height);
    const w = 640;
    const h = 300;
    const x = (view.width - w) / 2;
    const y = (view.height - h) / 2 - 20;
    panel(x, y, w, h);
    ctx.fillStyle = PALETTE.gold;
    ctx.fillRect(x, y, w, 4);
    text('THE AMBER ROAD', x + w / 2, y + 74, 46, PALETTE.text, 'center', 700);
    text('a crossing of Saltmere', x + w / 2, y + 104, 17, PALETTE.gold, 'center');
    const lines = [
      'Three errands carry you across the whole map: take the Tide Ledger at the Gullmarket,',
      'send it up the Voices Tower, and light the Lume Beacon on the far coast.',
      'Walk it, or ride the Saltrunner. The Span Bridge is the only way over the Withe.',
      '',
      'WASD or arrows move    E boards and leaves the hauler    SHIFT runs    M shows the map',
    ];
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], x + w / 2, y + 142 + i * 21, 13, i === 4 ? PALETTE.text : PALETTE.muted, 'center');
    }
    text('Press ENTER to set out', x + w / 2, y + h - 24, 18, PALETTE.gold, 'center', 700);
  }

  function drawMapOverlay(state, camera) {
    ctx.fillStyle = 'rgba(8,11,14,0.72)';
    ctx.fillRect(0, 0, view.width, view.height);
    const w = Math.min(920, view.width - 80);
    const h = Math.min(560, view.height - 90);
    const x = (view.width - w) / 2;
    const y = (view.height - h) / 2;
    panel(x, y, w, h, PALETTE.gold);
    text('SALTMERE', x + 22, y + 32, 16, PALETTE.text, 'left', 700);
    text('the whole world, one road at a time', x + w - 22, y + 32, 12, PALETTE.muted, 'right');
    const inner = { x: x + 16, y: y + 44, w: w - 32, h: h - 62 };
    const scale = Math.min(inner.w / WORLD.width, inner.h / WORLD.height);
    const mapX = inner.x + (inner.w - WORLD.width * scale) / 2;
    const mapY = inner.y + (inner.h - WORLD.height * scale) / 2;
    const toMap = (wx, wy) => ({ x: mapX + wx * scale, y: mapY + wy * scale });
    ctx.save();
    roundRect(ctx, inner.x, inner.y, inner.w, inner.h, 6);
    ctx.clip();
    ctx.fillStyle = DISTRICT_STYLE.heath.ground;
    ctx.fillRect(inner.x, inner.y, inner.w, inner.h);
    for (const district of DISTRICTS_AREAS_LIST) {
      const p = toMap(district.x, district.y);
      ctx.fillStyle = DISTRICT_STYLE[district.id].ground;
      ctx.fillRect(p.x, p.y, district.w * scale, district.h * scale);
      ctx.strokeStyle = 'rgba(255,244,214,0.10)';
      ctx.lineWidth = 1;
      ctx.strokeRect(p.x, p.y, district.w * scale, district.h * scale);
      text(district.name.toUpperCase(), p.x + district.w * scale / 2, p.y + district.h * scale / 2, 11, 'rgba(244,238,226,0.5)', 'center', 700);
    }
    ctx.fillStyle = PALETTE.water;
    ctx.beginPath();
    const sea0 = toMap(SEA[0][0], SEA[0][1]);
    ctx.moveTo(sea0.x, sea0.y);
    for (const point of SEA.slice(1)) {
      const p = toMap(point[0], point[1]);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = PALETTE.water;
    ctx.lineWidth = RIVER_HALF * 2 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const river0 = toMap(RIVER[0][0], RIVER[0][1]);
    ctx.moveTo(river0.x, river0.y);
    for (const point of RIVER.slice(1)) {
      const p = toMap(point[0], point[1]);
      ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(226,214,186,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const [from, to] of ROAD_EDGES) {
      const a = toMap(ROAD_NODES[from][0], ROAD_NODES[from][1]);
      const b = toMap(ROAD_NODES[to][0], ROAD_NODES[to][1]);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    if (state.route && state.route.length > 1) {
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 3;
      ctx.beginPath();
      const r0 = toMap(state.route[0].x, state.route[0].y);
      ctx.moveTo(r0.x, r0.y);
      for (const point of state.route.slice(1)) {
        const p = toMap(point.x, point.y);
        ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
    for (const landmark of LANDMARKS) {
      const p = toMap(landmark.x, landmark.y);
      ctx.fillStyle = 'rgba(20,24,28,0.75)';
      ctx.fillRect(p.x - 22, p.y - 9, 44, 15);
      ctx.fillStyle = PALETTE.gold;
      ctx.fillRect(p.x - 2.5, p.y - 2.5, 5, 5);
      text(landmark.name, p.x, p.y + 3, 9, PALETTE.text, 'center', 700);
    }
    const actor = state.player.inVehicle ? state.vehicle : state.player;
    const pp = toMap(actor.x, actor.y);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
    text('M closes the map', x + w / 2, y + h - 12, 11, PALETTE.muted, 'center');
  }

  // ---- the frame ----------------------------------------------------------

  function draw(world, camera, screen, ui) {
    lastScene = { world, camera, screen, ui };
    const state = world.state;
    const time = state.time;
    ctx.setTransform(view.scale, 0, 0, view.scale, 0, 0);
    ctx.fillStyle = PALETTE.void;
    ctx.fillRect(0, 0, view.width, view.height);

    const bounds = visibleBounds(camera);
    drawGround(bounds, camera);
    drawSea(camera, time);
    drawRoads(camera);
    drawRoute(camera, state, time);

    // Everything with a place on the ground is drawn back to front.
    const drawables = [];
    for (const building of state.buildings) {
      if (building.x + building.w < bounds.x0 || building.x > bounds.x1) continue;
      if (building.y + building.h < bounds.y0 || building.y > bounds.y1) continue;
      drawables.push({ y: building.y + building.h, kind: 'b', ref: building });
    }
    for (const prop of state.props) {
      if (prop.x < bounds.x0 - 20 || prop.x > bounds.x1 + 20) continue;
      if (prop.y < bounds.y0 - 40 || prop.y > bounds.y1 + 40) continue;
      drawables.push({ y: prop.y, kind: 'p', ref: prop });
    }
    for (const landmark of LANDMARKS) {
      if (landmark.x < bounds.x0 - 200 || landmark.x > bounds.x1 + 200) continue;
      if (landmark.y < bounds.y0 - 200 || landmark.y > bounds.y1 + 200) continue;
      drawables.push({ y: landmark.y, kind: 'l', ref: landmark });
    }
    for (const lamp of state.lamps) {
      if (lamp.x < bounds.x0 - 20 || lamp.x > bounds.x1 + 20) continue;
      if (lamp.y < bounds.y0 - 30 || lamp.y > bounds.y1 + 30) continue;
      drawables.push({ y: lamp.y, kind: 'lmp', ref: lamp });
    }
    if (!state.player.inVehicle) drawables.push({ y: state.vehicle.y, kind: 'v' });
    drawables.push({ y: state.player.y, kind: 'pl' });
    drawables.sort((a, b) => a.y - b.y);
    for (const item of drawables) {
      if (item.kind === 'b') drawBuilding(item.ref, camera);
      else if (item.kind === 'p') drawProp(item.ref, camera);
      else if (item.kind === 'l') drawLandmark(item.ref, camera, state, time);
      else if (item.kind === 'lmp') drawLamp(item.ref, camera, time);
      else if (item.kind === 'v') drawVehicle(state.vehicle, camera, state, time);
      else drawPlayer(state.player, camera, state);
    }

    drawParticles(state, camera);
    drawObjectiveArrow(state, camera, time);

    // A soft vignette, so the edges of the frame fall away and the middle reads brighter.
    const vignette = ctx.createRadialGradient(view.width / 2, view.height / 2, view.height * 0.34, view.width / 2, view.height / 2, view.height * 0.9);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.40)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, view.width, view.height);

    if (screen !== SCREEN_TITLE) {
      drawQuestPanel(state, world);
      drawMinimap(state, world, camera);
      drawControls(state);
      drawRidingPanel(state);
      drawDistrictBanner(state, time);
      drawBanner(state, time);
      if (ui.showMap) drawMapOverlay(state, camera);
    }
    if (screen === SCREEN_TITLE) drawTitle(state, time);
    if (screen === SCREEN_PAUSED) {
      ctx.fillStyle = 'rgba(8,11,14,0.55)';
      ctx.fillRect(0, 0, view.width, view.height);
      text('Paused', view.width / 2, view.height / 2, 40, PALETTE.text, 'center', 700);
      text('Press ESC to carry on', view.width / 2, view.height / 2 + 30, 15, PALETTE.muted, 'center');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, resize };
}
