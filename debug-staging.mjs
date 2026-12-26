import { createWorld } from './game/src/world.js';
import { stageShot } from './game/src/shots.js';
for (const seed of [7, 1, 20261227]) {
  for (const name of ['overview', 'travel', 'vehicle', 'task']) {
    const world = createWorld(seed);
    const scene = stageShot(name, world);
    const s = world.state;
    const ok = Number.isFinite(scene.camera.x) && Number.isFinite(scene.camera.y) && Number.isFinite(s.player.x);
    console.log(seed, name, ok ? 'ok' : 'NaN!', JSON.stringify({
      cam: [Math.round(scene.camera.x), Math.round(scene.camera.y)],
      player: [Math.round(s.player.x), Math.round(s.player.y)],
    }));
    if (!ok) {
      const bad = s.buildings.filter(b => !Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.w) || !Number.isFinite(b.h));
      console.log('   bad buildings:', bad.length, JSON.stringify(bad.slice(0, 2)));
      const badProps = s.props.filter(p => !Number.isFinite(p.x) || !Number.isFinite(p.y));
      console.log('   bad props:', badProps.length);
    }
  }
}
