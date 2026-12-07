import { random } from '../../shared/engine/rng';
import { unpack } from '../../shared/engine/snapshot';
import { AREA, HEIGHT, WIDTH, inBounds, tileAt, xy, type Edition, type Landmark, type World } from '../../shared/engine/types';

const cell = 28;
const w = cell * WIDTH;
const h = cell * HEIGHT;
// Draw at twice the layout size so ink stays sharp on 2x and 3x phone screens.
const RESOLUTION = 2;
const ink = '#414b30';
const accent = '#913d25';
const paper = '#f4ead0';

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
  ctx.lineWidth = 5;
  ctx.strokeStyle = paper;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function building(ctx: CanvasRenderingContext2D, mark: Landmark) {
  const [x, y] = center(mark.tile);
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = paper;
  dot(ctx, 0, 0, 13);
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
  }
  ctx.restore();
  label(ctx, mark.name, x, y + 23);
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

  for (const mark of world.landmarks) building(ctx, mark);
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
  hint?: number[];
  people?: number[][];
  villagers?: number[][];
  heat?: Uint8Array;
  ghostProgress?: number;
  walker?: number;
  endpoints?: boolean;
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
      if (marks.route?.length) {
        stroke(marks.route, paper, 10);
        stroke(marks.route, accent, 5);
        if (marks.walker !== undefined) pawn(marks.route, marks.walker);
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
