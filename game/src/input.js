// Keyboard and mouse, read every frame. Steering is Arrow keys or WASD; Space brakes;
// the mouse steers while held down (its sideways offset from the car) and clicks the
// on-screen buttons. Enter confirms, P pauses, R restarts.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;

const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'brake',
  Enter: 'confirm',
  KeyP: 'pause',
  Escape: 'pause',
  KeyR: 'restart',
};

/** @param {HTMLCanvasElement} canvas */
export function createInput(canvas) {
  const held = new Set();
  const actions = { bits: 0 };
  // Mouse position in canvas CSS pixels, and whether the button is held.
  const mouse = { x: 0, y: 0, down: false, clicked: false, clickX: 0, clickY: 0 };

  function onKeyDown(event) {
    const name = KEYMAP[event.code];
    if (name === undefined) return;
    event.preventDefault();
    if (event.repeat) return;
    held.add(name);
    if (name === 'confirm') actions.bits |= ACTION_CONFIRM;
    if (name === 'pause') actions.bits |= ACTION_PAUSE;
    if (name === 'restart') actions.bits |= ACTION_RESTART;
  }
  function onKeyUp(event) {
    const name = KEYMAP[event.code];
    if (name !== undefined) held.delete(name);
  }
  function onPointer(event, down) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
    mouse.down = down;
    if (down) {
      mouse.clicked = true;
      mouse.clickX = mouse.x;
      mouse.clickY = mouse.y;
    }
  }
  function onPointerDown(event) { onPointer(event, true); }
  function onPointerMove(event) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
  }
  function onPointerUp(event) { onPointer(event, false); }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    mouse,
    takeActions() {
      const bits = actions.bits;
      actions.bits = 0;
      return bits;
    },
    takeClick() {
      if (!mouse.clicked) return null;
      mouse.clicked = false;
      return { x: mouse.clickX, y: mouse.clickY };
    },
    /**
     * The player's driving input this frame. `carScreenX` is the player's car in canvas
     * CSS pixels, so the mouse can steer by pointing left or right of the car.
     */
    drive(carScreenX) {
      let steer = 0;
      if (held.has('left')) steer -= 1;
      if (held.has('right')) steer += 1;
      if (mouse.down && steer === 0) {
        steer = Math.max(-1, Math.min(1, (mouse.x - carScreenX) / 220));
        if (Math.abs(steer) < 0.08) steer = 0;
      }
      // Mouse down means "drive": throttle on, steer toward the pointer.
      return {
        steer,
        throttle: held.has('up') || mouse.down ? 1 : 0,
        brake: held.has('down') || held.has('brake') ? 1 : 0,
      };
    },
  };
}
