// input.js — keyboard and mouse, gathered in one place. Keys are tracked
// as a held-set the player code polls each frame; presses (E to mount,
// M for the map, Esc to pause) fire once through the onPress callback.
// Mouse clicks are reported with canvas coordinates so the HUD can decide
// whether a click hit the minimap, a button, or the world itself.

export function createInput(canvas, onPress, onClick) {
  const held = new Set();
  const mouse = { x: 0, y: 0, down: false };

  const GAME_KEYS = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab',
    'KeyW', 'KeyA', 'KeyS', 'KeyD',
  ]);

  window.addEventListener('keydown', (event) => {
    if (GAME_KEYS.has(event.code)) event.preventDefault();
    if (!event.repeat) onPress(event.code);
    held.add(event.code);
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => { held.clear(); mouse.down = false; });

  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
  });
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
    mouse.down = true;
    onClick(mouse.x, mouse.y, event.button);
  });
  window.addEventListener('pointerup', () => { mouse.down = false; });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    held,
    mouse,
    // Movement intent as a -1..1 vector from WASD or the arrow keys.
    moveVector() {
      let x = 0, y = 0;
      if (held.has('KeyA') || held.has('ArrowLeft')) x -= 1;
      if (held.has('KeyD') || held.has('ArrowRight')) x += 1;
      if (held.has('KeyW') || held.has('ArrowUp')) y -= 1;
      if (held.has('KeyS') || held.has('ArrowDown')) y += 1;
      const len = Math.hypot(x, y);
      return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
    },
    throttle() {
      let t = 0;
      if (held.has('KeyW') || held.has('ArrowUp')) t += 1;
      if (held.has('KeyS') || held.has('ArrowDown')) t -= 1;
      return t;
    },
    steer() {
      let s = 0;
      if (held.has('KeyA') || held.has('ArrowLeft')) s -= 1;
      if (held.has('KeyD') || held.has('ArrowRight')) s += 1;
      return s;
    },
    sprinting() {
      return held.has('ShiftLeft') || held.has('ShiftRight');
    },
  };
}
