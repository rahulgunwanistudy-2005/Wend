import { random } from '../../shared/engine/rng';
import { unpack } from '../../shared/engine/snapshot';
import { directions } from '../../shared/engine/route';
import { shortName } from '../../shared/engine/terrain';
import { AREA, HEIGHT, WIDTH, inBounds, tileAt, xy, type Edition, type Landmark, type Power, type World } from '../../shared/engine/types';

const cell = 28;
const w = cell * WIDTH;
const h = cell * HEIGHT;
// Draw at twice the layout size so ink stays sharp on 2x and 3x phone screens.
const RESOLUTION = 2;
const ink = '#414b30';
const accent = '#913d25';
const paper = '#f4ead0';
const gold = '#b07a14';
const POWER_LABEL: Record<Power['kind'], string> = { clock: '−10s', swift: 'Horse', rope: 'Rope' };

// A power waiting on the map: a gold medallion with its sign, and what it does.
function power(ctx: CanvasRenderingContext2D, entry: Power, taken: boolean) {
  const [x, y] = center(entry.tile);
  ctx.save();
  ctx.globalAlpha = taken ? .35 : 1;
  ctx.fillStyle = paper;
  dot(ctx, x, y, 14.5);
  ctx.fillStyle = gold;
  dot(ctx, x, y, 12.5);
  ctx.strokeStyle = '#fff6dc';
  ctx.fillStyle = '#fff6dc';
  ctx.lineWidth = 2;
  ctx.lineCap = ctx.lineJoin = 'round';
  if (entry.kind === 'clock') {
    ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.stroke();
    line(ctx, [[x, y - 4.5], [x, y], [x + 3.5, y + 2]]);
  } else if (entry.kind === 'swift') {
    // A horseshoe.
    ctx.beginPath(); ctx.arc(x, y - 1, 6, Math.PI * .85, Math.PI * 2.15); ctx.stroke();
    dot(ctx, x - 5.6, y + 5, 1.4); dot(ctx, x + 5.6, y + 5, 1.4);
  } else {
    // A coil of rope.
    ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 3.4, 0, Math.PI * 2); ctx.stroke();
    line(ctx, [[x + 7, y], [x + 9.5, y + 5]]);
  }
  ctx.restore();
  if (!taken) label(ctx, POWER_LABEL[entry.kind], x, y + 24, gold, 18);
}

const center = (tile: number) => {
  const [x, y] = xy(tile);
  return [x * cell + cell / 2, y * cell + cell / 2] as const;
};

function line(ctx: CanvasRenderingContext2D, points: ReadonlyArray<readonly [number, number]>) {
  if (!points.length) return;
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.stroke();
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color = ink, size = 22) {
  ctx.font = `${size}px "Instrument Serif", Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Keep every label whole: names near the edge slide inward instead of being cut off.
  // 14 clears the double frame drawn 6–9px in from the edge.
  const half = ctx.measureText(text).width / 2 + 14;
  const scale = ctx.getTransform().a || 1;
  x = Math.min(Math.max(x, half), ctx.canvas.width / scale - half);
  y = Math.min(Math.max(y, size / 2 + 12), ctx.canvas.height / scale - size / 2 - 12);
  ctx.lineWidth = 5;
  ctx.strokeStyle = paper;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

export const clock = (centiseconds: number) => {
  const seconds = Math.round(centiseconds / 100);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

function building(ctx: CanvasRenderingContext2D, mark: Landmark, labelled: boolean) {
  const [x, y] = center(mark.tile);
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = paper;
  dot(ctx, 0, 0, mark.icon === 'cottage' ? 9.5 : 13);
  ctx.lineWidth = 1.65;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = ink;
  ctx.fillStyle = '#c1aa77';
  switch (mark.icon) {
    case 'gate':
      ctx.strokeRect(-9, -9, 4, 18);
      ctx.strokeRect(5, -9, 4, 18);
      line(ctx, [[-5, 7], [-5, -1], [0, -5], [5, -1], [5, 7]]);
      break;
    case 'well':
      ctx.beginPath(); ctx.ellipse(0, 5, 9, 4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      line(ctx, [[-7, 4], [-7, -4], [0, -10], [7, -4], [7, 4], [-7, 4]]);
      break;
    case 'mill':
      ctx.strokeRect(-4, -4, 8, 13);
      line(ctx, [[-9, -10], [8, 5]]);
      line(ctx, [[7, -12], [-8, 6]]);
      break;
    case 'orchard':
      dot(ctx, -5, -3, 5); dot(ctx, 5, -2, 5); dot(ctx, 0, -6, 5);
      line(ctx, [[-8, 8], [0, 5], [8, 8]]);
      line(ctx, [[0, 5], [0, -3]]);
      break;
    case 'pond':
      ctx.strokeStyle = '#626b52';
      for (const y of [-5, 0, 5]) line(ctx, [[-9, y], [-4, y - 2], [2, y + 1], [9, y - 1]]);
      break;
    case 'chapel':
      line(ctx, [[-8, 8], [-8, -1], [0, -7], [8, -1], [8, 8], [-8, 8]]);
      line(ctx, [[0, -7], [0, -13]]);
      line(ctx, [[-3, -10], [3, -10]]);
      break;
    case 'bakery':
      line(ctx, [[-10, -2], [0, -8], [10, -2], [7, -2], [7, 8], [-7, 8], [-7, -2], [-10, -2]]);
      line(ctx, [[3, -6], [3, -10], [6, -10], [6, -4]]);
      break;
    case 'cottage':
      ctx.fillStyle = '#d8c69a';
      ctx.beginPath();
      ctx.moveTo(-6, 6); ctx.lineTo(-6, -1); ctx.lineTo(0, -6); ctx.lineTo(6, -1); ctx.lineTo(6, 6); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.strokeRect(-1.5, 2, 3, 4);
      break;
  }
  ctx.restore();
  if (labelled) label(ctx, shortName(mark), x, y + (mark.icon === 'cottage' ? 18 : 23), ink, mark.icon === 'cottage' ? 18 : 22);
}

function chevron(ctx: CanvasRenderingContext2D, tile: number, direction: number) {
  const [cx, cy] = center(tile);
  const [dx, dy] = directions[direction];
  const length = Math.hypot(dx, dy);
  const ux = dx / length, uy = dy / length;
  ctx.strokeStyle = 'rgba(96,84,48,.42)';
  ctx.lineWidth = 1.3;
  for (const shift of [-3.5, 3.5]) {
    const px = cx + ux * shift, py = cy + uy * shift;
    line(ctx, [[px - ux * 3 - uy * 4, py - uy * 3 + ux * 4], [px + ux * 2, py + uy * 2], [px - ux * 3 + uy * 4, py - uy * 3 - ux * 4]]);
  }
}

function baseMap(ctx: CanvasRenderingContext2D, world: World, edition: Edition) {
  const tiers = unpack(edition.tiers);
  const rand = random(`${world.seed}:ink`);
  const snow = edition.errand.weather === 'snow';
  ctx.fillStyle = snow ? '#eae7db' : '#e7dcad';
  ctx.fillRect(0, 0, w, h);

  for (let tile = 0; tile < AREA; tile++) {
    const [x, y] = xy(tile);
    const left = x * cell;
    const top = y * cell;
    const terrain = world.terrain[tile];
    const tier = tiers[tile];
    const tileRand = random(`${world.seed}:${tile}:texture`);
    const tint = tileRand();
    if (terrain === 'water' || terrain === 'ford') {
      ctx.fillStyle = terrain === 'water' ? '#8e9a76' : '#b1ae7e';
      ctx.fillRect(left, top, cell + .3, cell + .3);
      ctx.strokeStyle = 'rgba(246,237,200,.58)';
      ctx.lineWidth = 1.05;
      for (const offset of [6, 16, 24]) {
        const row = top + offset + tint * 3;
        line(ctx, [[left + 2, row], [left + 8, row - 1.5], [left + 16, row + 1], [left + 23, row - 1]]);
      }
      if (tier === 3) {
        ctx.fillStyle = snow ? '#c3bda4' : '#ac8657';
        ctx.fillRect(left + 7, top, 14, cell);
        ctx.strokeStyle = '#68543a';
        for (const plank of [1, 7, 13, 19, 25]) line(ctx, [[left + 7, top + plank], [left + 21, top + plank + .5]]);
      }
      continue;
    }
    if (terrain === 'woods') {
      ctx.fillStyle = snow ? '#b9c0a5' : tint > .45 ? '#a8af7a' : '#adb583';
      ctx.fillRect(left, top, cell + .4, cell + .4);
      ctx.strokeStyle = '#505d3e';
      ctx.lineWidth = 1.15;
      const dx = left + 7 + tint * 12;
      for (const offset of [0, 8]) line(ctx, [[dx - 6, top + 13 + offset], [dx, top + 5 + offset], [dx + 6, top + 13 + offset]]);
      line(ctx, [[dx, top + 20], [dx, top + 26]]);
      continue;
    }
    if (terrain === 'rock') {
      ctx.fillStyle = '#beb693';
      ctx.strokeStyle = '#746d51';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(left + 6, top + 20); ctx.lineTo(left + 11, top + 9); ctx.lineTo(left + 20, top + 10);
      ctx.lineTo(left + 23, top + 18); ctx.closePath(); ctx.fill(); ctx.stroke();
      continue;
    }
    if (tier) continue;
    if (terrain === 'meadow' || world.low[tile] && edition.errand.weather === 'rain') {
      ctx.fillStyle = edition.errand.weather === 'rain' && world.low[tile] ? '#c4a874' : '#d0cb92';
      ctx.globalAlpha = .5;
      ctx.fillRect(left, top, cell + .4, cell + .4);
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(82,86,44,.32)';
      for (let i = 0; i < 6; i++) dot(ctx, left + 3 + tileRand() * 22, top + 3 + tileRand() * 22, .8);
    } else if (tint > .58) {
      ctx.strokeStyle = '#a2a36a';
      ctx.lineWidth = .8;
      line(ctx, [[left + 7, top + 20], [left + 9, top + 16], [left + 11, top + 19]]);
    }
  }

  // Rounded joins read as ground worn by feet. Stone dots separate lanes
  // from footpaths even when a player sees the map in grayscale.
  ctx.lineCap = 'round';
  for (let tile = 0; tile < AREA; tile++) {
    const tier = tiers[tile];
    if (!tier || tier === 3) continue;
    const [x, y] = xy(tile);
    const [cx, cy] = center(tile);
    ctx.strokeStyle = snow ? '#c9c6b1' : tier === 2 ? '#a8875d' : '#c6a474';
    ctx.lineWidth = tier === 2 ? 15 : 10;
    ctx.fillStyle = ctx.strokeStyle;
    dot(ctx, cx, cy, ctx.lineWidth / 2);
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
      if (!inBounds(x + dx, y + dy) || !tiers[tileAt(x + dx, y + dy)]) continue;
      if (dx && dy && (tiers[tileAt(x + dx, y)] || tiers[tileAt(x, y + dy)])) continue;
      line(ctx, [[cx, cy], center(tileAt(x + dx, y + dy))]);
    }
    if (tier === 2) {
      ctx.fillStyle = '#685338';
      for (const [dx, dy] of [[-5, 2], [2, -3], [6, 2]]) dot(ctx, cx + dx, cy + dy, 1.05);
    }
  }

  ctx.lineWidth = .8;
  ctx.strokeStyle = 'rgba(62,65,34,.19)';
  for (let x = 0; x <= WIDTH; x += 4) line(ctx, [[x * cell, 0], [x * cell, h]]);
  for (let y = 0; y <= HEIGHT; y += 4) line(ctx, [[0, y * cell], [w, y * cell]]);
  ctx.fillStyle = 'rgba(65,59,31,.14)';
  for (let i = 0; i < 2100; i++) dot(ctx, rand() * w, rand() * h, rand() * .9);

  const { errand } = edition;
  if (errand.rules?.slopes) {
    for (let tile = 0; tile < AREA; tile++) if (world.slope[tile] >= 0 && !tiers[tile]) chevron(ctx, tile, world.slope[tile]);
  }
  if (errand.rules?.ferry && world.ferry) {
    const [a, b] = world.ferry.map(center);
    ctx.strokeStyle = '#5d4a33';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 5]);
    line(ctx, [a, b]);
    ctx.setLineDash([]);
    for (const [x, y] of [a, b]) {
      ctx.fillStyle = '#9b7a4f';
      ctx.fillRect(x - 8, y - 5, 16, 10);
      ctx.strokeStyle = '#5d4a33';
      for (const plank of [-4, 0, 4]) line(ctx, [[x + plank, y - 5], [x + plank, y + 5]]);
    }
    label(ctx, 'Ferry', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 10, '#5d4a33', 18);
  }
  const stops = new Set(errand.parcels?.flatMap((parcel) => [parcel.to, parcel.from ?? -1]) ?? []);
  for (const mark of world.landmarks) building(ctx, mark, mark.icon !== 'cottage' || stops.has(mark.tile));
  for (const lane of edition.lanes) {
    if (!lane.name) continue;
    const [x, y] = center(lane.anchor);
    label(ctx, lane.name, Math.max(70, Math.min(w - 70, x)), Math.max(18, y - 11), '#614e37', 20);
  }
  ctx.strokeStyle = '#4e573b';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(6, 6, w - 12, h - 12);
  ctx.strokeRect(9, 9, w - 18, h - 18);
  const compass = { x: w - 45, y: 54 };
  ctx.fillStyle = paper;
  dot(ctx, compass.x, compass.y, 23);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.4;
  line(ctx, [[compass.x - 12, compass.y], [compass.x + 12, compass.y]]);
  line(ctx, [[compass.x, compass.y - 14], [compass.x, compass.y + 14]]);
  line(ctx, [[compass.x - 4, compass.y - 7], [compass.x, compass.y - 14], [compass.x + 4, compass.y - 7]]);
  label(ctx, 'N', compass.x, compass.y - 25, ink, 17);
}

export interface Marks {
  route?: number[];
  // Parcel states while drawing or walking: 0 waiting, 1 carried, 2 delivered.
  status?: number[];
  best?: number[];
  leader?: number[];
  hint?: number[];
  people?: number[][];
  villagers?: number[][];
  heat?: Uint8Array;
  ghostProgress?: number;
  walker?: number;
  endpoints?: boolean;
  // Which of the day's powers the current line has taken.
  taken?: boolean[];
}

export function createMap(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  const base = document.createElement('canvas');
  base.width = canvas.width = w * RESOLUTION;
  base.height = canvas.height = h * RESOLUTION;
  const background = base.getContext('2d')!;
  ctx.setTransform(RESOLUTION, 0, 0, RESOLUTION, 0, 0);
  background.setTransform(RESOLUTION, 0, 0, RESOLUTION, 0, 0);
  let active: Edition | undefined;

  function stroke(route: readonly number[], color: string, width: number, dash: number[] = []) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.setLineDash(dash);
    line(ctx, route.map(center));
    ctx.setLineDash([]);
  }

  function pawn(route: number[], step: number) {
    const index = Math.min(Math.floor(step), route.length - 1);
    const a = route[index];
    if (a === undefined) return;
    const [x, y] = center(a);
    const [nextX, nextY] = center(route[index + 1] ?? a);
    const f = step - index;
    const px = x + (nextX - x) * f;
    const py = y + (nextY - y) * f;
    ctx.fillStyle = paper;
    dot(ctx, px, py, 9);
    ctx.fillStyle = accent;
    dot(ctx, px, py - 3, 3);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.7;
    line(ctx, [[px - 4, py + 4], [px, py + 1], [px + 4, py + 4]]);
  }

  function tags(edition: Edition, status?: number[]) {
    const { parcels, start, rules } = edition.errand;
    if (!parcels) return;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    parcels.forEach((parcel, i) => {
      const state = status?.[i] ?? 0;
      const [x, y] = center(parcel.to);
      const done = state === 2;
      ctx.fillStyle = paper;
      ctx.fillRect(x + 4, y - 22, 19, 19);
      ctx.fillStyle = done ? '#e9dfc0' : accent;
      ctx.fillRect(x + 5.5, y - 20.5, 16, 16);
      ctx.font = '600 11px "IBM Plex Sans", sans-serif';
      ctx.fillStyle = done ? accent : '#fff9e7';
      ctx.fillText(done ? '✓' : String(i + 1), x + 13.5, y - 12);
      if (parcel.opens && rules.hours && !done) label(ctx, `opens ${clock(parcel.opens)}`, x + 13, y - 30, accent, 15);
      if (parcel.from !== null && state === 0) {
        const [px, py] = center(parcel.from);
        ctx.fillStyle = paper;
        ctx.fillRect(px - 23, py - 22, 19, 19);
        ctx.fillStyle = '#c1aa77';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.4;
        ctx.fillRect(px - 21.5, py - 20.5, 16, 16);
        ctx.strokeRect(px - 21.5, py - 20.5, 16, 16);
        ctx.fillStyle = ink;
        ctx.fillText(String(i + 1), px - 13.5, py - 12);
      }
    });
    const waiting = parcels.filter((parcel, i) => parcel.from === null && (status?.[i] ?? 0) === 0).length;
    if (status && waiting) {
      const [x, y] = center(start);
      label(ctx, `${waiting} more at A`, x, y - 25, ink, 16);
    }
  }

  return {
    set(world: World, edition: Edition) {
      active = edition;
      baseMap(background, world, edition);
      this.draw();
    },
    draw(marks: Marks = {}) {
      ctx.drawImage(base, 0, 0, w, h);
      if (!active) return;
      if (marks.heat) {
        for (let tile = 0; tile < AREA; tile++) {
          if (!marks.heat[tile]) continue;
          const [x, y] = center(tile);
          ctx.fillStyle = `rgba(151,71,29,${Math.min(.39, marks.heat[tile] / 550)})`;
          dot(ctx, x, y, 8 + marks.heat[tile] / 42);
        }
      }
      for (const [routes, color] of [[marks.villagers, 'rgba(55,70,48,.30)'], [marks.people, 'rgba(127,65,39,.38)']] as const) {
        for (const ghost of routes ?? []) {
          const count = Math.max(2, Math.ceil(ghost.length * (marks.ghostProgress ?? 1)));
          stroke(ghost.slice(0, count), color, 2.2);
        }
      }
      if (marks.hint) stroke(marks.hint, 'rgba(140,68,39,.57)', 3.3, [5, 8]);
      if (marks.leader?.length) stroke(marks.leader, 'rgba(61,83,57,.55)', 4, [2, 6]);
      if (marks.best?.length) {
        stroke(marks.best, paper, 8);
        stroke(marks.best, '#3d5339', 3.6, [9, 6]);
      }
      if (marks.route?.length) {
        stroke(marks.route, paper, 10);
        stroke(marks.route, accent, 5);
        if (marks.walker !== undefined) pawn(marks.route, marks.walker);
      }
      if (marks.endpoints !== false) {
        (active.errand.powers ?? []).forEach((entry, i) => power(ctx, entry, Boolean(marks.taken?.[i])));
        tags(active, marks.status);
      }
      if (marks.endpoints !== false) {
        for (const [tile, letter] of [[active.errand.start, 'A'], [active.errand.goal, 'B']] as const) {
          const [x, y] = center(tile);
          ctx.fillStyle = paper;
          dot(ctx, x, y, 13.5);
          ctx.fillStyle = letter === 'A' ? '#3d5339' : accent;
          dot(ctx, x, y, 10.8);
          ctx.font = '600 13px "IBM Plex Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#fff9e7';
          ctx.fillText(letter, x, y + 1);
        }
      }
    },
  };
}
