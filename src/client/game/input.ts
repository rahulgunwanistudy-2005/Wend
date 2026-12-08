import { Runner, type Task } from '../../shared/engine/delivery';
import { stepCost, type Board } from '../../shared/engine/route';
import { distance } from '../../shared/engine/terrain';
import { HEIGHT, WIDTH, inBounds, tileAt, xy } from '../../shared/engine/types';

export interface Drawing {
  route(): number[];
  undo(): void;
  reset(): void;
}

// The line is drawn in legs. Reaching a stop where something happens (a parcel
// handed over or picked up) locks the leg with a chime, and a new leg starts.
// Pulling back over the current leg erases it; later legs may cross earlier ones.
export function bindRoute(
  canvas: HTMLCanvasElement,
  board: Board,
  task: Task,
  permitted: () => boolean,
  changed: (stop: boolean) => void,
): Drawing {
  const legs: number[][] = [[task.start]];
  let pointer: number | null = null;
  const route = () => legs.flatMap((leg, i) => i ? leg.slice(1) : leg);
  const current = () => legs[legs.length - 1];
  const last = () => current()[current().length - 1];

  function walked() {
    const tiles = route();
    const runner = new Runner(board, task);
    for (const tile of tiles.slice(1)) if (!runner.step(tile)) break;
    return runner;
  }

  function arrivedAtStop() {
    const runner = walked();
    return runner.stops.at(-1)?.index === route().length - 1 && !runner.finished;
  }

  let stopped = false;
  function move(tile: number) {
    const leg = current();
    const previous = leg.indexOf(tile);
    if (previous >= 0) {
      leg.splice(previous + 1);
      return true;
    }
    // Powers already taken change the ground: the rope makes water passable.
    if (!Number.isFinite(stepCost(walked().ground, last(), tile))) return false;
    leg.push(tile);
    if (arrivedAtStop()) {
      legs.push([tile]);
      stopped = true;
    }
    return true;
  }

  function drawTo(target: number) {
    if (target < 0 || target === last()) return;
    stopped = false;
    const ferry = board.ferry;
    if (ferry) {
      const here = last();
      const other = here === ferry[0] ? ferry[1] : here === ferry[1] ? ferry[0] : -1;
      if (other >= 0 && distance(target, other) <= 1.5) move(other);
    }
    const [x, y] = xy(last());
    const [endX, endY] = xy(target);
    const steps = Math.max(Math.abs(endX - x), Math.abs(endY - y));
    for (let i = 1; i <= steps; i++) {
      const next = tileAt(Math.round(x + (endX - x) * i / steps), Math.round(y + (endY - y) * i / steps));
      if (next === last()) continue;
      if (!move(next)) break;
    }
    changed(stopped);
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
    if (tile < 0) return;
    // Grab the line anywhere to pull it back to that point; elsewhere, keep drawing.
    for (let i = legs.length - 1; i >= 0; i--) {
      const at = legs[i].lastIndexOf(tile);
      if (at < 0 || (i > 0 && at === 0)) continue;
      legs.splice(i + 1);
      legs[i].splice(at + 1);
      break;
    }
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
    if (tile !== last()) drawTo(tile);
    else changed(false);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerId === pointer) drawTo(eventTile(event));
  });
  for (const event of ['pointerup', 'lostpointercapture', 'pointercancel']) {
    canvas.addEventListener(event, () => { pointer = null; });
  }

  function backspace() {
    if (current().length > 1) current().pop();
    else if (legs.length > 1) {
      legs.pop();
      if (current().length > 1) current().pop();
    }
  }

  const moves: Record<string, [number, number]> = {
    ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0],
    q: [-1, -1], e: [1, -1], z: [-1, 1], c: [1, 1],
  };
  canvas.addEventListener('keydown', (event) => {
    if (!permitted()) return;
    if (event.key === 'Backspace') {
      event.preventDefault();
      backspace();
      changed(false);
      return;
    }
    if (event.key === 'f' && board.ferry) {
      const here = last();
      const other = here === board.ferry[0] ? board.ferry[1] : here === board.ferry[1] ? board.ferry[0] : -1;
      if (other >= 0) drawTo(other);
      return;
    }
    const delta = moves[event.key];
    if (!delta) return;
    event.preventDefault();
    const [x, y] = xy(last());
    if (inBounds(x + delta[0], y + delta[1])) drawTo(tileAt(x + delta[0], y + delta[1]));
  });

  return {
    route,
    undo() {
      if (current().length > 1) current().splice(1);
      else if (legs.length > 1) {
        legs.pop();
        if (current().length > 1) current().pop();
      }
      changed(false);
    },
    reset() {
      legs.splice(0, legs.length, [task.start]);
      changed(false);
    },
  };
}
