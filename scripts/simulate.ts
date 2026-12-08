import { mkdir, writeFile } from 'node:fs/promises';
import { crc32, deflateSync } from 'node:zlib';
import { decodeRoute } from '../src/shared/engine/route';
import { generateWorld } from '../src/shared/engine/terrain';
import { errandTitle } from '../src/shared/engine/village';
import { unpack } from '../src/shared/engine/snapshot';
import { simulate } from '../src/shared/engine/simulate';
import { HEIGHT, WIDTH, xy, type Edition, type Terrain, type World } from '../src/shared/engine/types';

const scale = 18;
const w = WIDTH * scale;
const h = HEIGHT * scale;
const colors: Record<Terrain, [number, number, number]> = {
  grass: [228, 216, 168], meadow: [207, 203, 148], woods: [153, 165, 113],
  water: [131, 151, 116], ford: [166, 168, 120], rock: [177, 168, 136],
};
const paths: [number, number, number][] = [[192, 158, 103], [149, 108, 66], [99, 67, 44]];

function chunk(name: string, data: Buffer) {
  const bytes = Buffer.concat([Buffer.from(name), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(bytes));
  return Buffer.concat([length, bytes, crc]);
}

function png(world: World, edition: Edition) {
  const tiers = unpack(edition.tiers);
  const stride = w * 3 + 1;
  const pixels = Buffer.alloc(stride * h);
  const landmarks = new Set(world.landmarks.map(({ tile }) => tile));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tile = Math.floor(y / scale) * WIDTH + Math.floor(x / scale);
      const dx = x % scale - scale / 2;
      const dy = y % scale - scale / 2;
      const tier = tiers[tile];
      const texture = (x * 23 + y * 19) % 17;
      const ridge = Math.abs(dx) < scale * .34 || Math.abs(dy) < scale * .31;
      const path = tier && (tier === 3 ? Math.abs(dx) < 5 : ridge);
      let source = path ? paths[tier - 1] : colors[world.terrain[tile]];
      if (landmarks.has(tile) && Math.hypot(dx, dy) < 5) source = [86, 65, 46];
      const index = y * stride + x * 3 + 1;
      for (let channel = 0; channel < 3; channel++) {
        const lighten = !path && edition.errand.weather === 'snow' ? 13 : 0;
        const hatch = world.terrain[tile] === 'woods' && (x + y) % 8 < 2 ? -18 : 0;
        pixels[index + channel] = source[channel] + texture - 8 + lighten + hatch;
      }
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function arg(name: string, fallback: number, lo: number, hi: number) {
  const index = process.argv.indexOf(name);
  const value = index < 0 ? fallback : Number(process.argv[index + 1]);
  if (!Number.isInteger(value) || value < lo || value > hi) throw new Error(`Invalid ${name}`);
  return value;
}

const days = arg('--days', 30, 1, 90);
const people = arg('--players', 40, 0, 200);
const seed = 'wend-demo';
const { archive } = simulate(seed, days, people);
await mkdir('sim', { recursive: true });
const ledger = archive.map((edition) => {
  const tiers = unpack(edition.tiers);
  const world = generateWorld(seed, edition.valley);
  return {
    day: edition.day,
    date: edition.date,
    valley: world.name,
    kind: edition.valley.kind,
    title: errandTitle(edition),
    par: edition.errand.par,
    insight: edition.errand.insight,
    parRoute: decodeRoute(edition.errand.best)?.map(xy) ?? [],
    weather: edition.errand.weather,
    route: [xy(edition.errand.start), xy(edition.errand.goal)],
    parcels: edition.errand.parcels.map((parcel) => ({
      item: parcel.item,
      from: parcel.from === null ? 'A' : world.landmarks.find((mark) => mark.tile === parcel.from)?.name,
      to: world.landmarks.find((mark) => mark.tile === parcel.to)?.name,
      opens: parcel.opens,
    })),
    rules: edition.errand.rules,
    pathTiles: tiers.filter((tier) => tier === 1).length,
    laneTiles: tiers.filter((tier) => tier === 2).length,
    bridgeTiles: tiers.filter((tier) => tier === 3).length,
    namedLanes: edition.lanes.flatMap((lane) => lane.name ? [lane.name] : []),
  };
});
for (const edition of archive) {
  await writeFile(`sim/day-${String(edition.day).padStart(2, '0')}.png`, png(generateWorld(seed, edition.valley), edition));
}
await writeFile('sim/summary.json', JSON.stringify({ source: 'simulation', peoplePerDay: people, ledger }, null, 2) + '\n');
console.log(`Rendered ${days} simulated editions with ${people} synthetic walks per day.`);
console.log(JSON.stringify(ledger.at(-1)));
