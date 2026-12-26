// Keyboard and pointer input.
//
// Held keys give a movement axis and a run flag; one-shot presses (confirm, interact, pause,
// map) are queued as bit flags and taken once by the loop, so a press between two frames is
// never lost and never counted twice. The mouse is part of the controls too: a click confirms
// or interacts, the wheel zooms the camera.

export const ACTION_CONFIRM = 1;
export const ACTION_INTERACT = 2;
export const ACTION_PAUSE = 4;
export const ACTION_MAP = 8;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Space', 'Enter']);
const INTERACT = new Set(['KeyE']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MAP = new Set(['KeyM']);

export function createInput(target) {
  const held = new Set();
  let actions = 0;
  let wheel = 0;
  let click = false;
  let pointer = { x: 0, y: 0, inside: false };

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code) || DOWN.has(event.code) || LEFT.has(event.code) || RIGHT.has(event.code)) {
      held.add(event.code);
      event.preventDefault();
      return;
    }
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
      held.add('Shift');
      return;
    }
    if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (INTERACT.has(event.code)) {
      if (!event.repeat) actions |= ACTION_INTERACT;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MAP.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MAP;
    } else return;
    event.preventDefault();
  });

  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
  });

  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    held.clear();
  });

  target.addEventListener('pointerdown', (event) => {
    click = true;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.inside = true;
    actions |= ACTION_CONFIRM | ACTION_INTERACT;
    target.setPointerCapture?.(event.pointerId);
  });

  target.addEventListener('pointermove', (event) => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.inside = true;
  });

  target.addEventListener('pointerleave', () => {
    pointer.inside = false;
  });

  target.addEventListener('wheel', (event) => {
    wheel += event.deltaY;
    event.preventDefault();
  }, { passive: false });

  return {
    /** -1, 0 or 1 on each axis, from the keys that are held down. */
    axis() {
      let x = 0;
      let y = 0;
      for (const code of held) {
        if (LEFT.has(code)) x -= 1;
        if (RIGHT.has(code)) x += 1;
        if (UP.has(code)) y -= 1;
        if (DOWN.has(code)) y += 1;
      }
      const length = Math.hypot(x, y);
      if (length > 1) {
        x /= length;
        y /= length;
      }
      return { x, y };
    },
    /** True while a run key is held. */
    running() {
      return held.has('Shift');
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The wheel's movement since the last call, in pixels. */
    takeWheel() {
      const taken = wheel;
      wheel = 0;
      return taken;
    },
    /** True when the pointer was clicked since the last call. */
    takeClick() {
      const taken = click;
      click = false;
      return taken;
    },
    pointer() {
      return pointer;
    },
  };
}
