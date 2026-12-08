import { weekdayOf } from './calendar';
import { boardFor } from './costs';
import { Fields, habitFields, habits, solve, type Task } from './delivery';
import { encodeRoute } from './route';
import { hash, random, shuffle } from './rng';
import { type Errand, type Parcel, type Power, type PowerKind, type Rules, type Weather, type World } from './types';

export function weatherFor(seed: string, date: string, day: number): Weather {
  if (date >= '2026-12-08' && date <= '2026-12-16') return 'snow';
  if (day === 1) return 'clear';
  const epochDay = Math.floor(Date.parse(date) / 86_400_000);
  const week = Math.floor(epochDay / 7);
  return epochDay % 7 === Math.floor(random(`${seed}:rain:${week}`)() * 7) ? 'rain' : 'clear';
}

interface DayPlan {
  parcels: number;
  pickups: number;
  hours: number;
  rules: Rules;
  powers: PowerKind[];
  // The best route must beat every simple strategy by at least this share.
  insight: number;
}

const rules = (more: Partial<Rules> = {}): Rules => ({ pickups: true, ferry: false, slopes: false, hours: false, capacity: 9, ...more });

// Each weekday adds one idea and keeps the ones before it. Every round must
// also beat "nearest stop first" and "grab every power first".
export const WEEK: DayPlan[] = [
  { parcels: 3, pickups: 1, hours: 0, insight: .15, powers: ['clock'], rules: rules() },
  { parcels: 4, pickups: 2, hours: 0, insight: .25, powers: ['clock', 'swift'], rules: rules() },
  { parcels: 4, pickups: 1, hours: 0, insight: .3, powers: ['clock', 'swift', 'rope'], rules: rules({ ferry: true }) },
  { parcels: 4, pickups: 2, hours: 0, insight: .3, powers: ['clock', 'swift', 'rope'], rules: rules({ ferry: true, slopes: true }) },
  { parcels: 5, pickups: 2, hours: 2, insight: .3, powers: ['clock', 'swift', 'rope'], rules: rules({ ferry: true, slopes: true, hours: true }) },
  { parcels: 5, pickups: 1, hours: 1, insight: .3, powers: ['clock', 'swift', 'rope'], rules: rules({ ferry: true, slopes: true, hours: true, capacity: 2 }) },
  { parcels: 5, pickups: 2, hours: 2, insight: .35, powers: ['clock', 'swift', 'rope'], rules: rules({ ferry: true, slopes: true, hours: true, capacity: 3 }) },
];

export const NEW_TODAY = [
  { title: 'Deliveries', text: 'Carry each parcel to its door in any order, then finish at B. Walk over the clock to take 10s off.' },
  { title: 'The horse', text: 'Walk over the horse and every later step is 40% faster.' },
  { title: 'The rope', text: 'Walk over the rope to wade water and climb rocks. The ferry runs too.' },
  { title: 'Hillsides', text: 'Arrows point downhill. Walking downhill is twice as fast; climbing is much slower.' },
  { title: 'Opening hours', text: 'Some doors open later. Arrive early with their parcel and you wait on the step.' },
  { title: 'Two hands', text: 'Carry at most two parcels. Come back for the rest.' },
  { title: 'The Grand Errand', text: 'Everything at once. Carry at most three.' },
];

export const POWERS: Record<PowerKind, { name: string; short: string; text: string }> = {
  clock: { name: 'Clock', short: '−10s', text: '10s off your time' },
  swift: { name: 'Horse', short: 'Horse', text: 'every later step 40% faster' },
  rope: { name: 'Rope', short: 'Rope', text: 'cross water and rocks' },
};

const DEPOT_ITEMS = ['Letters', 'Eggs', 'Honey', 'Rope', 'Seeds', 'Cheese', 'Wool', 'Nails', 'A lantern', 'Medicine', 'A kettle', 'Soap'];
const PICKUP_ITEMS: Record<string, string> = {
  mill: 'Flour', orchard: 'Apples', bakery: 'Bread', well: 'Water', pond: 'Reeds', chapel: 'Candles', gate: 'A crate',
};

export function planFor(_day: number, date: string) {
  return WEEK[weekdayOf(date)];
}

// Bumped whenever round generation changes, so a round that is still open
// when a new version installs can be rebuilt with the new rules.
export const ENGINE = 2;

export function errandFor(world: World, tiers: ArrayLike<number>, date: string, day: number, previous?: Errand): Errand {
  const weather = weatherFor(world.seed, date, day);
  const plan = planFor(day, date);
  const today: Rules = {
    ...plan.rules,
    ferry: plan.rules.ferry && Boolean(world.ferry),
    slopes: plan.rules.slopes && world.slope.some((direction) => direction >= 0),
  };
  const board = boardFor(world, tiers, weather, today);
  const fields = habitFields(board, new Fields(board));
  const rand = random(`${world.seed}:${world.valley.monday}:${date}:errand`);
  const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)];
  const named = world.landmarks.filter((mark) => mark.icon !== 'cottage');
  let best: Errand | undefined;
  let bestScore = -Infinity;

  for (let attempt = 0; attempt < 48; attempt++) {
    const start = pick(named.filter((mark) => mark.tile !== previous?.start)).tile;
    const goal = pick(named.filter((mark) => mark.tile !== start)).tile;
    const doors = shuffle(world.landmarks.filter((mark) => mark.tile !== start && mark.tile !== goal), rand);
    const items = shuffle(DEPOT_ITEMS, rand);
    const parcels: Parcel[] = [];
    for (let i = 0; i < plan.parcels; i++) {
      const door = doors.pop()!;
      if (i < plan.pickups && today.pickups) {
        const source = named.find((mark) => mark.tile !== start && mark.tile !== goal &&
          !parcels.some((parcel) => parcel.from === mark.tile || parcel.to === mark.tile) && mark.tile !== door.tile &&
          hash(`${date}:${attempt}:${i}:${mark.name}`) % 3 === 0) ??
          named.find((mark) => mark.tile !== start && mark.tile !== goal && mark.tile !== door.tile &&
            !parcels.some((parcel) => parcel.from === mark.tile || parcel.to === mark.tile));
        if (source) {
          parcels.push({ item: PICKUP_ITEMS[source.icon] ?? items.pop()!, from: source.tile, to: door.tile });
          continue;
        }
      }
      parcels.push({ item: items.pop()!, from: null, to: door.tile });
    }
    // Powers sit on cottages and landmarks that play no other part today.
    const used = new Set([start, goal, ...parcels.flatMap((parcel) => [parcel.to, parcel.from ?? start])]);
    const spare = shuffle(world.landmarks.filter((mark) => !used.has(mark.tile)), rand);
    const powers: Power[] = plan.powers.flatMap((kind) => {
      if (kind === 'rope' && !world.terrain.some((terrain) => terrain === 'water' || terrain === 'rock')) return [];
      const mark = spare.pop();
      return mark ? [{ kind, tile: mark.tile }] : [];
    });
    const task: Task = { start, goal, parcels, rules: today, powers };
    if (plan.hours && today.hours) {
      const loose = solve(board, { ...task, rules: { ...today, hours: false } }, fields.board);
      if (!loose) continue;
      for (const parcel of parcels.slice(-plan.hours)) {
        parcel.opens = Math.round(loose.par * (.32 + rand() * .4) / 100) * 100;
      }
    }
    const solution = solve(board, task, fields.board);
    if (!solution?.exact) continue;
    const ceiling = 3000 + plan.parcels * 1300;
    const { careful, ...simple } = habits(board, task, fields);
    const strongest = Math.min(...Object.values(simple));
    const insight = Number.isFinite(strongest) ? Math.round((strongest / solution.par - 1) * 1000) / 1000 : 0;
    // A trap: neither the quickest next stop nor grabbing powers first is the best order.
    const trap = careful > solution.par && simple.collector > solution.par;
    const errand: Errand = { ...task, weather, par: solution.par, best: encodeRoute(solution.route), insight };
    const fits = solution.par >= 1500 && solution.par <= ceiling;
    // Keep the most creative round of all the candidates, not the first good one.
    const score = insight - (trap ? 0 : 1) - (fits ? 0 : 2) - (insight >= plan.insight ? 0 : .5);
    if (!best || score > bestScore) {
      best = errand;
      bestScore = score;
    }
  }
  if (!best) throw new Error('Village has no reachable errand');
  return { ...best, engine: ENGINE };
}
