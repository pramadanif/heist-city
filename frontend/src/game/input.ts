// Keyboard + touch input, read every frame by the controller.
type Action = 'up' | 'down' | 'left' | 'right' | 'brake' | 'sprint';

const KEYMAP: Record<string, Action> = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'brake', ShiftLeft: 'sprint', ShiftRight: 'sprint',
};

export const input = {
  held: new Set<Action>(),
  stick: { x: 0, y: 0 }, // touch joystick, x right, y forward, each -1..1
};

export function axis() {
  const h = input.held;
  const x = (h.has('right') ? 1 : 0) - (h.has('left') ? 1 : 0) + input.stick.x;
  const y = (h.has('up') ? 1 : 0) - (h.has('down') ? 1 : 0) + input.stick.y;
  return { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) };
}

export function bindKeyboard(onAction: (code: string) => void) {
  const down = (e: KeyboardEvent) => {
    const a = KEYMAP[e.code];
    if (a) { input.held.add(a); if (a === 'brake' || e.code.startsWith('Arrow')) e.preventDefault(); }
    if (!e.repeat) onAction(e.code);
  };
  const up = (e: KeyboardEvent) => { const a = KEYMAP[e.code]; if (a) input.held.delete(a); };
  const blur = () => input.held.clear();
  addEventListener('keydown', down);
  addEventListener('keyup', up);
  addEventListener('blur', blur);
  return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', blur); };
}
