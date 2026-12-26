// Every sound in Saltmere is made here, in the browser, out of oscillators and noise.
// There are no audio files: the game loads nothing from the network.
//
// The context is only created after the player's first click or key press, because browsers
// will not let a page make noise before that.

let context = null;
let master = null;
let engine = null;
let wind = null;
let muted = false;

function noiseBuffer(seconds) {
  const length = Math.floor(context.sampleRate * seconds);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = last * 3.2;
  }
  return buffer;
}

/** Start the audio engine. Safe to call more than once. */
export function startAudio() {
  if (context) {
    if (context.state === 'suspended') context.resume();
    return;
  }
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  context = new AudioContextClass();
  master = context.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(context.destination);

  // The wind over the salt: filtered noise, very low, always there.
  const windSource = context.createBufferSource();
  windSource.buffer = noiseBuffer(4);
  windSource.loop = true;
  const windFilter = context.createBiquadFilter();
  windFilter.type = 'bandpass';
  windFilter.frequency.value = 420;
  windFilter.Q.value = 0.7;
  const windGain = context.createGain();
  windGain.gain.value = 0.05;
  windSource.connect(windFilter).connect(windGain).connect(master);
  windSource.start();
  wind = windGain;

  // The Saltrunner's engine, silent until it is driven.
  const engineOsc = context.createOscillator();
  engineOsc.type = 'sawtooth';
  engineOsc.frequency.value = 46;
  const engineFilter = context.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.frequency.value = 320;
  const engineGain = context.createGain();
  engineGain.gain.value = 0;
  engineOsc.connect(engineFilter).connect(engineGain).connect(master);
  engineOsc.start();
  engine = { osc: engineOsc, gain: engineGain, filter: engineFilter };
}

/** The engine's note and volume follow the hauler's speed. */
export function setEngine(speedRatio, running) {
  if (!engine) return;
  const now = context.currentTime;
  engine.osc.frequency.setTargetAtTime(42 + speedRatio * 78, now, 0.12);
  engine.filter.frequency.setTargetAtTime(240 + speedRatio * 620, now, 0.15);
  engine.gain.gain.setTargetAtTime(running ? 0.05 + speedRatio * 0.1 : 0, now, 0.15);
}

/** A soft footfall on dirt, stone or boards. */
export function playStep(surface) {
  if (!context) return;
  const now = context.currentTime;
  const source = context.createBufferSource();
  source.buffer = noiseBuffer(0.12);
  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = surface === 'road' ? 620 : 340;
  filter.Q.value = 1.1;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.08, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
  source.connect(filter).connect(gain).connect(master);
  source.start(now);
  source.stop(now + 0.13);
}

/** A two-note chime for a finished errand. */
export function playChime() {
  if (!context) return;
  const now = context.currentTime;
  for (const [index, freq] of [523.25, 784].entries()) {
    const osc = context.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const gain = context.createGain();
    const at = now + index * 0.13;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.16, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.55);
    osc.connect(gain).connect(master);
    osc.start(at);
    osc.stop(at + 0.6);
  }
}

/** A low horn for the whole errand chain being finished. */
export function playHorn() {
  if (!context) return;
  const now = context.currentTime;
  const osc = context.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.value = 110;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.2, now + 0.06);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
  osc.connect(filter).connect(gain).connect(master);
  osc.start(now);
  osc.stop(now + 1.6);
}

/** A click for menus and boards. */
export function playClick(pitch) {
  if (!context) return;
  const now = context.currentTime;
  const osc = context.createOscillator();
  osc.type = 'square';
  osc.frequency.value = pitch || 660;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.07, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
  osc.connect(gain).connect(master);
  osc.start(now);
  osc.stop(now + 0.1);
}

/** The hauler's steam vent when the player gets in or out. */
export function playSteam() {
  if (!context) return;
  const now = context.currentTime;
  const source = context.createBufferSource();
  source.buffer = noiseBuffer(0.5);
  const filter = context.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = 1800;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.13, now + 0.04);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
  source.connect(filter).connect(gain).connect(master);
  source.start(now);
  source.stop(now + 0.5);
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
