// Boot and the one loop.
//
// Input is read every frame, the world advances in fixed 1/60 s steps (several in a slow frame,
// none in a fast one) and the renderer paints what is there. The game moves between three
// screens: title, play and paused.
//
// ?seed=N fixes the world that grows. ?shot=overview|travel|vehicle|task (with &seed=N) plays
// that scene with the real rules instead of the loop, paints it and sets window.__shotReady
// for the screenshot.

import { CAMERA, MAX_FRAME, STEP } from './config.js';
import { createWorld } from './world.js';
import { createRenderer, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { ACTION_CONFIRM, ACTION_INTERACT, ACTION_MAP, ACTION_PAUSE, createInput } from './input.js';
import { stageShot } from './shots.js';
import { playChime, playClick, playHorn, playSteam, playStep, setEngine, startAudio } from './audio.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 20261227;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas);
const camera = { x: world.state.player.x, y: world.state.player.y, zoom: CAMERA.zoom };

function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

function announce(message) {
  status.textContent = message;
}

function actor() {
  return world.state.player.inVehicle ? world.state.vehicle : world.state.player;
}

function followCamera() {
  const target = actor();
  camera.x += (target.x - camera.x) * CAMERA.follow;
  camera.y += (target.y - camera.y) * CAMERA.follow;
}

function runShot(name) {
  const scene = stageShot(name, world);
  camera.x = scene.camera.x;
  camera.y = scene.camera.y;
  camera.zoom = scene.camera.zoom;
  let painted = 0;
  function paint() {
    renderer.draw(world, camera, scene.screen, { showMap: scene.showMap });
    painted += 1;
    if (painted < 3) requestAnimationFrame(paint);
    else {
      window.__shotReady = true;
      status.textContent = 'DIAG painted=' + painted + ' canvas=' + canvas.width + 'x' + canvas.height +
        ' inner=' + window.innerWidth + 'x' + window.innerHeight + ' dpr=' + window.devicePixelRatio +
        ' zoom=' + camera.zoom + ' camx=' + camera.x + ' camy=' + camera.y;
    }
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let accumulator = 0;
  let last = performance.now();
  let lastPhase = 0;

  function begin() {
    world.reset();
    camera.x = world.state.player.x;
    camera.y = world.state.player.y;
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Set out. The Tide Ledger is at the Gullmarket.');
    playClick(520);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MAP) {
      // The map is a drawing, not a screen: it toggles over the play view.
      showMap = !showMap;
      playClick(720);
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    }
    if (actions & ACTION_CONFIRM) {
      if (screen === SCREEN_TITLE || screen === SCREEN_PAUSED) begin();
    }
    if (actions & ACTION_INTERACT && screen === SCREEN_PLAY) {
      const outcome = world.interact();
      if (outcome & 4) {
        playSteam();
        announce('Aboard the Saltrunner. W and S drive it, A and D steer.');
      } else if (outcome & 8) {
        playSteam();
        announce('Out of the hauler, on foot again.');
      } else if (outcome & 1) {
        playChime();
        announce(world.state.quests.banner + '.');
      } else {
        announce('Nothing here to use.');
      }
    }
  }

  let showMap = false;

  function step() {
    const control = input.axis();
    control.run = input.running();
    const events = world.step(STEP, control);
    if (events & 2) {
      playHorn();
      announce('The Amber Road is lit. Saltmere is open again.');
    } else if (events & 1) {
      playChime();
      announce(world.state.quests.banner + '. ' + (world.currentQuest()?.title ?? ''));
    }
    // Footfalls: one sound each time the stride turns over.
    const phase = Math.floor(world.state.player.walkPhase / Math.PI);
    if (phase !== lastPhase) {
      lastPhase = phase;
      if (world.state.speed > 20 && !world.state.player.inVehicle) playStep(world.state.onRoad ? 'road' : 'ground');
    }
    setEngine(world.state.speed / 352, world.state.player.inVehicle);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    const wheel = input.takeWheel();
    if (wheel !== 0) {
      camera.zoom = clamp(camera.zoom * (wheel > 0 ? 0.9 : 1.1), CAMERA.minZoom, CAMERA.maxZoom);
    }
    if (screen === SCREEN_TITLE) {
      // The town keeps turning behind the title card.
      world.step(STEP, { x: 0, y: 0, run: false });
      camera.x += 0.35;
    } else {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step();
        accumulator -= STEP;
      }
      if (screen !== SCREEN_PLAY) accumulator = 0;
      followCamera();
    }
    renderer.draw(world, camera, screen, { showMap });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // The first press is also the browser's cue that sound is allowed.
  const unlock = () => {
    startAudio();
    window.removeEventListener('keydown', unlock);
    window.removeEventListener('pointerdown', unlock);
  };
  window.addEventListener('keydown', unlock);
  window.addEventListener('pointerdown', unlock);

  announce('The Amber Road. Press Enter to set out.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
