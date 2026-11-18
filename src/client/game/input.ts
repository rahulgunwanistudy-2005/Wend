import { HEIGHT, WIDTH, inBounds, tileAt, xy } from '../../shared/engine/types';
import { stepCost } from '../../shared/engine/route';

export function bindRoute(
  canvas: HTMLCanvasElement,
  grid: number[],
  start: number,
  route: number[],
  permitted: () => boolean,
  changed: () => void,
) {
  let pointer: number | null = null;

  function move(tile: number) {
    const previous = route.indexOf(tile);
    if (previous >= 0) {
      route.splice(previous + 1);
      return true;
    }
    if (!Number.isFinite(stepCost(grid, route.at(-1) ?? start, tile))) return false;
    route.push(tile);
    return true;
  }

  function drawTo(target: number) {
    if (target < 0) return;
    const last = route.at(-1) ?? start;
    if (last === target) return;
    const [x, y] = xy(last);
    const [endX, endY] = xy(target);
    const steps = Math.max(Math.abs(endX - x), Math.abs(endY - y));
    for (let i = 1; i <= steps; i++) {
      const nextX = Math.round(x + (endX - x) * i / steps);
      const nextY = Math.round(y + (endY - y) * i / steps);
      if (!move(tileAt(nextX, nextY))) break;
    }
    changed();
  }

  function eventTile(event: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(WIDTH * (event.clientX - rect.left) / rect.width);
    const y = Math.floor(HEIGHT * (event.clientY - rect.top) / rect.height);
    return inBounds(x, y) ? tileAt(x, y) : -1;
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (!permitted() || pointer !== null || event.button !== 0) return;
    const tile = eventTile(event);
    const previous = route.indexOf(tile);
    if (previous < 0) return;
    route.splice(previous + 1);
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
    changed();
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerId === pointer) drawTo(eventTile(event));
  });
  for (const event of ['pointerup', 'lostpointercapture', 'pointercancel']) {
    canvas.addEventListener(event, () => { pointer = null; });
  }

  const moves: Record<string, [number, number]> = {
    ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0],
    q: [-1, -1], e: [1, -1], z: [-1, 1], c: [1, 1],
  };
  canvas.addEventListener('keydown', (event) => {
    if (!permitted()) return;
    if (event.key === 'Backspace') {
      event.preventDefault();
      if (route.length > 1) route.pop();
      changed();
    }
    const delta = moves[event.key];
    if (!delta) return;
    event.preventDefault();
    const [x, y] = xy(route.at(-1) ?? start);
    const nextX = x + delta[0];
    const nextY = y + delta[1];
    if (inBounds(nextX, nextY)) drawTo(tileAt(nextX, nextY));
  });
}
