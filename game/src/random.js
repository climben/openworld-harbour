// A small seeded random number generator (mulberry32 by the usual recipe), with the two
// helpers the world builder keeps needing: a whole number in a range and a chance.
// The same seed always grows the same Saltmere, which is what makes the screenshot scenes
// repeatable.

export function createRng(seed) {
  let a = (seed | 0) || 1;
  const next = function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (low, high) => low + next() * (high - low);
  next.int = (low, high) => Math.floor(low + next() * (high - low + 1));
  next.chance = (p) => next() < p;
  next.pick = (list) => list[Math.floor(next() * list.length) % list.length];
  return next;
}
