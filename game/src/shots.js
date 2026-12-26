// The screenshot scenes behind ?shot=overview|travel|vehicle|task (with &seed=N).
//
// Every scene is played by the real rules: the courier is walked and driven along the roads by
// the same movement code a player uses, the errand chain runs itself when the courier reaches
// its landmark, and the camera is placed where the shot needs it. The same seed always gives
// the same frame.

import { CAMERA, QUESTS, ROAD_NODES } from './config.js';

const STEP = 1 / 60;

/** The next point of the road route that is worth walking towards. */
function nextWaypoint(state) {
  const route = state.route;
  if (!route || route.length === 0) return null;
  const actor = state.player.inVehicle ? state.vehicle : state.player;
  for (const point of route) {
    if (Math.hypot(point.x - actor.x, point.y - actor.y) > 46) return point;
  }
  return route[route.length - 1];
}

/** Walking: head straight for the next point of the route. */
function walkControl(state) {
  const target = nextWaypoint(state);
  if (!target) return { x: 0, y: 0, run: true };
  const actor = state.player;
  const dx = target.x - actor.x;
  const dy = target.y - actor.y;
  const length = Math.hypot(dx, dy) || 1;
  return { x: dx / length, y: dy / length, run: true };
}

/** Driving: full throttle, and steer towards the next point of the route. */
function driveControl(state) {
  const target = nextWaypoint(state);
  if (!target) return { x: 0, y: 0, run: false };
  const actor = state.vehicle;
  const desired = Math.atan2(target.y - actor.y, target.x - actor.x);
  let difference = desired - actor.angle;
  while (difference > Math.PI) difference -= Math.PI * 2;
  while (difference < -Math.PI) difference += Math.PI * 2;
  const steer = Math.abs(difference) < 0.08 ? 0 : difference > 0 ? 1 : -1;
  return { x: steer, y: 1, run: false };
}

function run(world, seconds, driving) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const control = driving ? driveControl(world.state) : walkControl(world.state);
    world.step(STEP, control);
  }
}

/**
 * Play the named scene and return where to put the camera.
 * overview: the whole town from above, with the route across it.
 * travel: the courier on foot on the road to the Span Bridge.
 * vehicle: the Saltrunner running east along the river road.
 * task: the courier at the Lume Beacon, with the beacon lit and the errand done.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  let camera = { x: state.player.x, y: state.player.y, zoom: CAMERA.zoom };

  if (name === 'overview') {
    // The ledger is taken, so the errand is the long road east to the Voices Tower.
    world.completeQuest();
    run(world, 1.2, false);
    const quest = QUESTS[state.quests.index];
    const place = world.landmarkById(quest.place);
    const actor = state.player;
    camera = {
      x: actor.x + (place.x - actor.x) * 0.18,
      y: actor.y + (place.y - actor.y) * 0.18,
      zoom: 0.45,
    };
    return { camera, screen: 'play', showMap: false };
  }

  if (name === 'travel') {
    world.completeQuest();
    run(world, 6.4, false);
    camera = { x: state.player.x, y: state.player.y, zoom: 1.02 };
    return { camera, screen: 'play', showMap: false };
  }

  if (name === 'vehicle') {
    world.completeQuest();
    // The hauler is set down on the road that runs to the Span Bridge, nose pointing east.
    const from = ROAD_NODES.quay;
    const to = ROAD_NODES.bridge;
    const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
    state.vehicle.x = to[0] - Math.cos(angle) * 155;
    state.vehicle.y = to[1] - Math.sin(angle) * 155;
    state.vehicle.angle = angle;
    state.vehicle.speed = 95;
    state.player.inVehicle = true;
    state.vehicle.occupied = true;
    state.player.x = state.vehicle.x;
    state.player.y = state.vehicle.y;
    run(world, 0.75, true);
    camera = { x: state.vehicle.x, y: state.vehicle.y, zoom: 1.05 };
    return { camera, screen: 'play', showMap: false };
  }

  if (name === 'task') {
    // The ledger is taken and transmitted; the last errand is the beacon on the far coast.
    world.completeQuest();
    world.completeQuest();
    run(world, 22, false);
    camera = { x: state.player.x, y: state.player.y, zoom: 1.05 };
    return { camera, screen: 'play', showMap: false };
  }

  return { camera, screen: 'title', showMap: false };
}
