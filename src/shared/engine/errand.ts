import { weekdayOf } from './calendar';
import { boardFor } from './costs';
import { Fields, habitFields, habits, solve, type Task } from './delivery';
import { encodeRoute } from './route';
import { hash, random, shuffle } from './rng';
import { type Errand, type Parcel, type Rules, type Weather, type World } from './types';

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
  // The best route must beat every simple strategy by at least this share.
  insight: number;
}

// Each weekday adds one idea and keeps the ones before it.
export const WEEK: DayPlan[] = [
  { parcels: 2, pickups: 0, hours: 0, insight: .04, rules: { pickups: false, ferry: false, slopes: false, hours: false, capacity: 9 } },
  { parcels: 3, pickups: 2, hours: 0, insight: .06, rules: { pickups: true, ferry: false, slopes: false, hours: false, capacity: 9 } },
  { parcels: 3, pickups: 1, hours: 0, insight: .08, rules: { pickups: true, ferry: true, slopes: false, hours: false, capacity: 9 } },
  { parcels: 4, pickups: 2, hours: 0, insight: .1, rules: { pickups: true, ferry: true, slopes: true, hours: false, capacity: 9 } },
  { parcels: 4, pickups: 2, hours: 2, insight: .12, rules: { pickups: true, ferry: true, slopes: true, hours: true, capacity: 9 } },
  { parcels: 4, pickups: 1, hours: 1, insight: .12, rules: { pickups: true, ferry: true, slopes: true, hours: true, capacity: 2 } },
  { parcels: 5, pickups: 2, hours: 2, insight: .15, rules: { pickups: true, ferry: true, slopes: true, hours: true, capacity: 3 } },
];

export const NEW_TODAY = [
  { title: 'Deliveries', text: 'Carry each parcel from A to its door, in any order, then finish at B.' },
  { title: 'Pickups', text: 'Some parcels wait at a landmark. Collect them before you can deliver them.' },
  { title: 'The ferry', text: 'Step onto a jetty and drag across the water to the other jetty. The crossing always takes 2.60s.' },
  { title: 'Hillsides', text: 'Arrows point downhill. Walking downhill is twice as fast; climbing is much slower.' },
  { title: 'Opening hours', text: 'Some doors open later. Arrive early with their parcel and you wait on the step.' },
  { title: 'Two hands', text: 'Carry at most two parcels. Come back to A for the rest.' },
  { title: 'The Grand Errand', text: 'Everything at once. Carry at most three.' },
];

const DEPOT_ITEMS = ['Letters', 'Eggs', 'Honey', 'Rope', 'Seeds', 'Cheese', 'Wool', 'Nails', 'A lantern', 'Medicine', 'A kettle', 'Soap'];
const PICKUP_ITEMS: Record<string, string> = {
  mill: 'Flour', orchard: 'Apples', bakery: 'Bread', well: 'Water', pond: 'Reeds', chapel: 'Candles', gate: 'A crate',
};

export function planFor(day: number, date: string) {
  return day === 1 ? WEEK[0] : WEEK[weekdayOf(date)];
}

export function errandFor(world: World, tiers: ArrayLike<number>, date: string, day: number, previous?: Errand): Errand {
  const weather = weatherFor(world.seed, date, day);
  const plan = planFor(day, date);
  const rules: Rules = {
    ...plan.rules,
    ferry: plan.rules.ferry && Boolean(world.ferry),
    slopes: plan.rules.slopes && world.slope.some((direction) => direction >= 0),
  };
  const board = boardFor(world, tiers, weather, rules);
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
      if (i < plan.pickups && rules.pickups) {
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
    const task: Task = { start, goal, parcels, rules };
    if (plan.hours && rules.hours) {
      const loose = solve(board, { ...task, rules: { ...rules, hours: false } }, fields.board);
      if (!loose) continue;
      for (const parcel of parcels.slice(-plan.hours)) {
        parcel.opens = Math.round(loose.par * (.32 + rand() * .4) / 100) * 100;
      }
    }
    const solution = solve(board, task, fields.board);
    if (!solution?.exact) continue;
    const ceiling = 3000 + plan.parcels * 1300;
    const { careful, ...byEye } = habits(board, task, fields);
    const simple = Math.min(...Object.values(byEye));
    const insight = Number.isFinite(simple) ? Math.round((simple / solution.par - 1) * 1000) / 1000 : 0;
    // A trap: walking to whichever stop is quickest next is not the best order.
    const trap = careful > solution.par;
    const errand: Errand = { ...task, weather, par: solution.par, best: encodeRoute(solution.route), insight };
    const fits = solution.par >= 1500 && solution.par <= ceiling;
    const score = insight + (trap ? .05 : 0) - (fits ? 0 : 1);
    if (!best || score > bestScore) {
      best = errand;
      bestScore = score;
    }
    if (fits && insight >= plan.insight && (trap || plan.parcels < 3)) return errand;
  }
  if (!best) throw new Error('Village has no reachable errand');
  return best;
}
