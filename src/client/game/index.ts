import { WEEKDAYS } from '../../shared/engine/calendar';
import { boardFor } from '../../shared/engine/costs';
import { Runner, walkRoute, type Stop, type Task } from '../../shared/engine/delivery';
import { NEW_TODAY } from '../../shared/engine/errand';
import { decodeRoute, stepCost } from '../../shared/engine/route';
import { unpack } from '../../shared/engine/snapshot';
import { VALLEY_KINDS, generateWorld, shortName } from '../../shared/engine/terrain';
import type { Edition, Stats, Walk, World } from '../../shared/engine/types';
import { villagers } from '../../shared/engine/villagers';
import type { Ghosts, Leader } from '../../shared/protocol';
import { api, navigate, preview } from './api';
import { sounds } from './audio';
import { bindRoute, type Drawing } from './input';
import { journeys } from './journeys';
import { clock, createMap, type Marks } from './render';

const element = (id: string) => document.getElementById(id)!;
const button = (id: string) => element(id) as HTMLButtonElement;
const canvas = element('map') as HTMLCanvasElement;
const slider = element('archive-day') as HTMLInputElement;
const map = createMap(canvas);
const audio = sounds();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const seconds = (centiseconds: number) => `${(centiseconds / 100).toFixed(2)}s`;
const readableDays = (days: number) => `${days} ${days === 1 ? 'day' : 'days'}`;
const set = (id: string, text: string) => { element(id).textContent = text; };
const show = (id: string, visible = true) => { element(id).hidden = !visible; };
const status = (text = '') => set('status', text);
const describeError = (error: unknown) => error instanceof Error ? error.message : 'Try again shortly.';

function storage(key: string, value?: string) {
  try {
    if (value !== undefined) localStorage.setItem(key, value);
    return localStorage.getItem(key);
  } catch { return null; }
}

function muteLabel() {
  set('mute', audio.muted ? 'Sound off' : 'Sound on');
  button('mute').setAttribute('aria-pressed', String(audio.muted));
}

muteLabel();
button('mute').addEventListener('click', () => {
  audio.toggle();
  audio.unlock();
  muteLabel();
});

function nextFrame(duration: number, draw: (progress: number) => void): Promise<void> {
  if (reducedMotion.matches) {
    draw(1);
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let start: number | undefined;
    function frame(now: number) {
      start ??= now;
      const progress = Math.min(1, (now - start) / duration);
      draw(progress);
      if (progress === 1) resolve();
      else requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
}

function simulateRoute(board: ReturnType<typeof boardFor>, task: Task, route: readonly number[]) {
  const runner = new Runner(board, task);
  for (const tile of route.slice(1)) if (!runner.step(tile)) break;
  return runner;
}

async function start() {
  const today = await api.today();
  const edition = today.edition;
  const world = today.world;
  const errand = edition.errand;
  const tier = unpack(edition.tiers);
  const board = boardFor(world, tier, errand.weather, errand.rules);
  const task: Task = errand;
  const name = (tile: number) => {
    const mark = world.landmarks.find((landmark) => landmark.tile === tile);
    return mark ? shortName(mark) : 'the path';
  };
  const archive = new Map<number, Edition>([[edition.day, edition]]);
  let panel: 'draw' | 'walking' | 'end' | 'archive' = 'draw';
  let result = today.walk;
  let stats = today.stats;
  let reveal: Ghosts | undefined;
  let drawing: Drawing | undefined;
  let showBest = false;
  let showLeader = false;
  let boardTab: 'today' | 'week' = 'today';
  const firstDay = edition.day === 1 || edition.weekday === 0;
  const earlyVillagers = firstDay ? villagers(world, tier, errand, edition.day) : undefined;
  const route = () => drawing?.route() ?? [errand.start];
  const drawingMarks = (): Marks => {
    const tiles = route();
    return { route: tiles, status: simulateRoute(board, task, tiles).status, villagers: earlyVillagers };
  };
  let marks: Marks = drawingMarks();
  let historyToken = 0;
  let animationToken = 0;
  let historyRunning = false;

  function drawEdition(next: Edition, nextWorld: World = world) {
    map.set(nextWorld, next);
    map.draw(marks);
    set('edition-number', `Day ${next.day}`);
    const date = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })
      .format(new Date(next.date + 'T00:00:00Z'));
    set('edition-date', `${date} · ${nextWorld.name}, ${VALLEY_KINDS[nextWorld.valley.kind].toLowerCase()}`);
    const count = next.errand.parcels.length;
    set('errand', `${WEEKDAYS[next.weekday]}’s round · ${count} ${count === 1 ? 'parcel' : 'parcels'}`);
    set('weather', { clear: 'Clear ground', rain: 'Rain · muddy banks', snow: 'Snow · paths under cover' }[next.errand.weather]);
    element('from').lastChild!.textContent = ` ${name(next.errand.start)}`;
    element('to').lastChild!.textContent = ` ${name(next.errand.goal)}`;
  }

  function count() {
    const total = today.players + Number(Boolean(result) && !today.walk);
    set('people', preview ? `${today.players - Number(Boolean(today.walk))} simulated walkers` :
      `${total} ${total === 1 ? 'walker' : 'walkers'} today`);
  }

  function parcelList(state: number[]) {
    const list = element('parcels');
    list.replaceChildren(...errand.parcels.map((parcel, i) => {
      const item = document.createElement('li');
      const phase = state[i] === 2 ? 'delivered' : state[i] === 1 ? 'carried' : 'waiting';
      item.className = phase;
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = state[i] === 2 ? '✓' : String(i + 1);
      const what = document.createElement('span');
      const route = parcel.from === null ? `A → ${name(parcel.to)}` : `${name(parcel.from)} → ${name(parcel.to)}`;
      what.textContent = `${parcel.item} · ${route}`;
      if (parcel.opens && errand.rules.hours) {
        const hours = document.createElement('span');
        hours.className = 'hours';
        hours.textContent = ` · opens ${clock(parcel.opens)}`;
        what.append(hours);
      }
      const label = document.createElement('span');
      label.className = 'state';
      label.textContent = phase === 'delivered' ? 'Delivered' : phase === 'carried' ? 'Carrying' :
        parcel.from === null ? 'At A' : `At ${name(parcel.from)}`;
      item.append(tag, what, label);
      return item;
    }));
  }

  function paintRoute(stopped = false) {
    const tiles = route();
    const runner = simulateRoute(board, task, tiles);
    marks = { route: tiles, status: runner.status, villagers: tiles.length > 1 ? undefined : earlyVillagers };
    map.draw(marks);
    parcelList(runner.status);
    if (errand.rules.capacity < errand.parcels.length) {
      show('carrying');
      set('carrying', `Carrying ${runner.carried} of ${errand.rules.capacity}`);
    }
    if (stopped && runner.stops.length) {
      const stop = runner.stops.at(-1)!;
      audio.play(stop.delivered.length ? 'paper' : 'dirt');
      if (stop.wait) status(`You wait ${seconds(stop.wait)} for the door at ${name(stop.tile)} to open.`);
      else status();
    }
    set('estimate', seconds(runner.time));
    const ready = runner.finished;
    const left = errand.parcels.length - runner.delivered;
    set('instruction', ready ? 'Round complete. Walk it when you are happy with the time.' :
      left ? `Draw from A. ${left} ${left === 1 ? 'parcel' : 'parcels'} to deliver, then finish at B.` : 'All delivered. Finish at B.');
    button('walk').disabled = !ready || !today.signedIn || today.closed || panel !== 'draw';
  }

  function useReveal(progress = 1): Marks {
    const read = (routes?: string[]) => routes?.map((code) => decodeRoute(code) ?? []);
    const mine = result ? decodeRoute(result.route) : undefined;
    return {
      route: mine,
      status: errand.parcels.map(() => 2),
      people: read(reveal?.people),
      villagers: read(reveal?.villagers),
      heat: reveal && progress > .4 ? unpack(reveal.heat) : undefined,
      ghostProgress: progress,
      best: showBest && reveal?.best ? decodeRoute(reveal.best) : undefined,
      leader: showLeader && reveal?.leader ? decodeRoute(reveal.leader) : undefined,
    };
  }

  // Explains the gap to par in one or two sentences.
  function missed(walk: Walk, par: number, best: string) {
    if (walk.time === par) return 'You found the best possible route. Nobody can walk this round faster.';
    const mine = walkRoute(board, task, decodeRoute(walk.route) ?? []);
    const ideal = walkRoute(board, task, decodeRoute(best) ?? []);
    if (!mine || !ideal) return `${seconds(walk.time - par)} over par.`;
    const order = (stops: Stop[]) => stops.map((stop) => stop.tile);
    const a = order(mine.stops);
    const b = order(ideal.stops);
    const path = b.map(name).join(' → ');
    const split = b.findIndex((tile, i) => a[i] !== tile);
    if (split > 0 && split < b.length) {
      return `${seconds(walk.time - par)} over par. After ${name(b[split - 1])}, the best route went to ${name(b[split])}` +
        `${a[split] !== undefined ? ` rather than ${name(a[split])}` : ''}. Best order: ${path} → B.`;
    }
    const waited = (stops: Stop[]) => stops.reduce((sum, stop) => sum + stop.wait, 0);
    if (waited(mine.stops) > waited(ideal.stops) + 50) {
      return `${seconds(walk.time - par)} over par. You waited ${seconds(waited(mine.stops))} at closed doors; the best route waited ${seconds(waited(ideal.stops))}.`;
    }
    // Same order: find the leg that lost the most time.
    let worst = { loss: 0, from: errand.start, to: errand.goal };
    const arrive = (trip: typeof mine, i: number) => i < trip.stops.length ? trip.stops[i].at : trip.time;
    for (let i = 0; i <= b.length; i++) {
      const legMine = arrive(mine, i) - (i ? mine.times[mine.stops[i - 1].index] : 0);
      const legBest = arrive(ideal, i) - (i ? ideal.times[ideal.stops[i - 1].index] : 0);
      if (legMine - legBest > worst.loss) {
        worst = { loss: legMine - legBest, from: i ? b[i - 1] : errand.start, to: i < b.length ? b[i] : errand.goal };
      }
    }
    return `${seconds(walk.time - par)} over par with the best order. Most time went between ${name(worst.from)} and ` +
      `${worst.to === errand.goal ? 'B' : name(worst.to)} (${seconds(worst.loss)} slower). Look for worn ground, bridges${errand.rules.ferry ? ', the ferry' : ''}${errand.rules.slopes ? ' and downhill runs' : ''}.`;
  }

  function renderBoard() {
    const list = element('board');
    const rows: Leader[] = (boardTab === 'today' ? reveal?.leaders : reveal?.weekly) ?? [];
    element('tab-today').setAttribute('aria-selected', String(boardTab === 'today'));
    element('tab-week').setAttribute('aria-selected', String(boardTab === 'week'));
    list.replaceChildren(...rows.map((row) => {
      const item = document.createElement('li');
      if (row.you) item.className = 'you';
      const who = document.createElement('span');
      who.textContent = preview || row.name === 'You' || row.name === 'A walker' ? row.name : `u/${row.name}`;
      const score = document.createElement('span');
      score.className = 'score';
      score.textContent = boardTab === 'today' ? `${seconds(row.time)} ${'★'.repeat(row.stars)}` :
        `${row.points} pts · ${readableDays(row.days ?? 0)}`;
      item.append(who, score);
      return item;
    }));
    set('board-note', !rows.length ? 'No walks yet.' : boardTab === 'today'
      ? `${reveal?.rank ? `You are #${reveal.rank} of ${reveal.walkers}. ` : ''}Ties go to whoever walked first.`
      : 'Up to 100 points a day: par divided by your time. The week’s leader earns Pathfinder flair.');
  }

  function presentEnd(walk: Walk, score: Stats) {
    panel = 'end';
    show('draw-panel', false);
    show('end-panel');
    show('secondary');
    show('carrying', false);
    const par = reveal?.par || errand.par;
    set('stars', '★'.repeat(walk.stars) + '☆'.repeat(3 - walk.stars));
    element('stars').setAttribute('aria-label', `${walk.stars} out of 3 stars`);
    show('perfect', Boolean(par) && walk.time === par);
    set('result-title', walk.time === par ? 'A perfect round' : 'Round complete');
    set('result-time', seconds(walk.time));
    set('result-par', par ? seconds(par) : '—');
    set('missed', par ? missed(walk, par, reveal?.best || errand.best) : '');
    show('show-best', Boolean(reveal?.best || errand.best));
    show('show-leader', Boolean(reveal?.leader) && (reveal?.walkers ?? 0) > 1);
    const faster = reveal?.fasterThan;
    show('comparison', faster !== null && faster !== undefined);
    if (faster !== null && faster !== undefined) set('comparison', preview
      ? `Faster than ${faster}% of simulated walkers.` : `Faster than ${faster}% of today’s other walkers.`);
    set('streak', readableDays(score.lastDay >= today.currentDay - 1 ? score.streak : 0));
    set('perfects', String(score.perfects ?? 0));
    set('village-streak', readableDays(edition.villageStreak));
    const credit = score.pathfinders ? `Pathfinder of the week · ${score.pathfinders} ${score.pathfinders === 1 ? 'week' : 'weeks'} won` :
      score.trails ? `Trailblazer · ${score.trails} ${score.trails === 1 ? 'lane' : 'lanes'} you helped wear in` :
        score.names ? `Lanewright · ${score.names} named ${score.names === 1 ? 'lane' : 'lanes'}` : '';
    show('credit', Boolean(credit));
    set('credit', credit);
    show('share', !preview || today.currentDay > 1);
    show('flair', !preview && Boolean(credit));
    set('share', preview ? 'Rewind the valleys' : today.naming ? 'Name the new lane' : 'Share your result');
    if (!preview && !today.naming) button('share').title = 'Post a spoiler-free result as a Reddit comment';
    set('flair', score.pathfinders ? 'Wear Pathfinder flair' : score.trails ? 'Wear Trailblazer flair' : 'Wear Lanewright flair');
    renderBoard();
    marks = useReveal();
    map.draw(marks);
    count();
  }

  async function replay(walk: Walk) {
    panel = 'walking';
    show('secondary', false);
    show('controls', false);
    const drawn = decodeRoute(walk.route) ?? [];
    const runner = simulateRoute(board, task, drawn);
    // Arrival and departure time at each tile; they differ where a door made you wait.
    const arrivals = drawn.map((tile, i) => i ? runner.times[i - 1] + stepCost(board, drawn[i - 1], tile) : 0);
    const departures = runner.times;
    const duration = Math.min(8200, 2600 + walk.time * .07);
    let previous = -1;
    let delivered = 0;
    set('instruction', 'Walking your round…');
    const ghostRequest = api.ghosts().catch(() => undefined);
    await nextFrame(duration, (progress) => {
      const time = walk.time * progress;
      let index = 0;
      while (index + 1 < drawn.length && arrivals[index + 1] <= time) index++;
      const fraction = index + 1 < drawn.length && time > departures[index]
        ? (time - departures[index]) / Math.max(1, arrivals[index + 1] - departures[index]) : 0;
      if (index > previous && !reducedMotion.matches) {
        const stop = runner.stops.find((entry) => entry.index === index);
        if (stop?.delivered.length) audio.play('paper');
        else audio.play(tier[drawn[index]] ? 'dirt' : 'step');
      }
      previous = index;
      const state = errand.parcels.map(() => 0);
      for (const stop of runner.stops) {
        if (stop.index > index) break;
        for (const i of stop.picked) state[i] = 1;
        for (const i of stop.delivered) state[i] = 2;
      }
      const now = state.filter((value) => value === 2).length;
      if (now !== delivered) {
        delivered = now;
        parcelList(state);
      }
      set('estimate', seconds(Math.round(time)));
      marks = { route: drawn, walker: index + Math.min(1, Math.max(0, fraction)), status: state };
      map.draw(marks);
    });
    set('instruction', 'Revealing today’s walks…');
    audio.play('bell');
    reveal = await ghostRequest;
    void journeys.progress(.8, 'reveal');
    if (reveal) {
      await nextFrame(930, (progress) => {
        marks = useReveal(progress);
        map.draw(marks);
      });
    } else {
      status('Your walk was recorded. Reopen this round to load the reveal.');
    }
    presentEnd(walk, stats);
    void journeys.end(walk.stars);
  }

  async function loadArchive(day: number) {
    const token = ++historyToken;
    const selection = archive.get(day) ?? await api.rewind(day);
    archive.set(day, selection);
    if (panel !== 'archive' || token !== historyToken) return;
    slider.value = String(day);
    marks = { endpoints: false };
    const valley = selection.valley.monday === world.valley.monday ? world : generateWorld(today.seed, selection.valley);
    drawEdition(selection, valley);
    const ground = unpack(selection.tiers);
    const lanes = ground.filter((tile) => tile === 2).length;
    const bridges = ground.filter((tile) => tile === 3).length;
    set('archive-label', `Day ${day} of ${today.currentDay} · ${WEEKDAYS[selection.weekday]} in ${valley.name} · ` +
      `${lanes} lane tiles · ${bridges} bridge tiles`);
  }

  async function archiveRequest(day: number) {
    try { await loadArchive(day); }
    catch (error) { status(describeError(error)); }
  }

  function openRewind() {
    if (panel === 'walking') return;
    panel = 'archive';
    show('draw-panel', false);
    show('end-panel', false);
    show('archive-panel');
    show('secondary', false);
    show('rule', false);
    slider.max = String(today.currentDay);
    button('play-history').disabled = today.currentDay === 1;
    status();
    void archiveRequest(edition.day);
  }

  function closeRewind() {
    animationToken++;
    historyRunning = false;
    set('play-history', 'Play time-lapse');
    show('archive-panel', false);
    show('secondary');
    status();
    drawEdition(edition);
    if (result) presentEnd(result, stats);
    else {
      panel = 'draw';
      show('draw-panel');
      marks = drawingMarks();
      map.draw(marks);
    }
  }

  button('play-history').addEventListener('click', async () => {
    const token = ++animationToken;
    if (historyRunning) {
      historyRunning = false;
      set('play-history', 'Play time-lapse');
      return;
    }
    historyRunning = true;
    set('play-history', 'Pause time-lapse');
    status();
    for (let day = Math.max(1, Number(slider.value) === today.currentDay ? 1 : Number(slider.value));
      day <= today.currentDay && animationToken === token; day++) {
      await archiveRequest(day);
      if (day < today.currentDay) await new Promise((resolve) => setTimeout(resolve, reducedMotion.matches ? 460 : 260));
    }
    if (token === animationToken) {
      historyRunning = false;
      set('play-history', 'Play time-lapse');
    }
  });
  slider.addEventListener('input', () => {
    set('play-history', 'Play time-lapse');
    historyRunning = false;
    animationToken++;
    status();
    void archiveRequest(Number(slider.value));
  });
  button('rewind').addEventListener('click', openRewind);
  button('exit-history').addEventListener('click', closeRewind);
  button('how').addEventListener('click', () => {
    (element('help') as HTMLDetailsElement).open = true;
    element('help').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  button('walk').addEventListener('click', async () => {
    if (panel !== 'draw' || button('walk').disabled) return;
    panel = 'walking';
    button('walk').disabled = true;
    status();
    audio.unlock();
    try {
      const response = await api.walk(edition.day, route());
      result = response.walk;
      stats = response.stats;
      void journeys.progress(.5, 'walk');
    } catch (error) {
      panel = 'draw';
      paintRoute();
      status(describeError(error));
      return;
    }
    await replay(result);
  });
  button('clear').addEventListener('click', () => { if (panel === 'draw') drawing?.reset(); status(); });
  button('undo').addEventListener('click', () => { if (panel === 'draw') drawing?.undo(); status(); });
  button('today-link').addEventListener('click', () => {
    if (today.todayPost) void navigate(today.todayPost);
  });
  button('show-best').addEventListener('click', () => {
    showBest = !showBest;
    set('show-best', showBest ? 'Hide the best route' : 'Show the best route');
    marks = useReveal();
    map.draw(marks);
  });
  button('show-leader').addEventListener('click', () => {
    showLeader = !showLeader;
    set('show-leader', showLeader ? 'Hide the leader’s route' : 'Show the leader’s route');
    marks = useReveal();
    map.draw(marks);
  });
  button('tab-today').addEventListener('click', () => { boardTab = 'today'; renderBoard(); });
  button('tab-week').addEventListener('click', () => { boardTab = 'week'; renderBoard(); });

  button('share').addEventListener('click', async () => {
    if (preview) return openRewind();
    if (today.naming) return navigate(today.naming);
    button('share').disabled = true;
    try {
      const { url } = await api.share();
      set('share', 'Open your comment');
      status('Your result was shared.');
      await navigate(url);
    } catch (error) { status(describeError(error)); }
    finally { button('share').disabled = false; }
  });
  button('flair').addEventListener('click', async () => {
    button('flair').disabled = true;
    try { status(`You’re wearing ${(await api.flair()).text} flair.`); }
    catch (error) { status(describeError(error)); }
    finally { button('flair').disabled = false; }
  });
  button('community').addEventListener('click', () => {
    if (today.todayPost) void navigate(today.todayPost.split('/comments/')[0]);
  });
  button('forget').addEventListener('click', () => show('confirm-forget'));
  button('confirm-forget').addEventListener('click', async () => {
    button('confirm-forget').disabled = true;
    try { await api.forget(); location.reload(); }
    catch (error) { status(describeError(error)); button('confirm-forget').disabled = false; }
  });

  // The day's new rule, once per day.
  const rule = edition.day === 1 ? NEW_TODAY[0] : NEW_TODAY[edition.weekday];
  const ruleKey = `wend-rule:${edition.date}`;
  if (!result && !today.closed && !storage(ruleKey)) {
    set('rule-title', `${rule.title}.`);
    set('rule-text', rule.text);
    show('rule');
  }
  button('rule-close').addEventListener('click', () => {
    storage(ruleKey, 'seen');
    show('rule', false);
  });

  canvas.setAttribute('aria-label', `Village map. Start at A, ${name(errand.start)}. Deliver each parcel to its numbered door, then finish at B, ${name(errand.goal)}. ` +
    'Move with arrow keys or Q, E, Z and C for diagonals. Backspace erases a step. F takes the ferry from a jetty.');
  drawEdition(edition);
  count();
  parcelList(errand.parcels.map(() => 0));
  void journeys.ready();
  if (earlyVillagers && !result && !today.closed) set('people', 'Faint lines show villagers');
  void document.fonts.ready.then(() => { drawEdition(edition); map.draw(marks); });
  show('preview-note', preview);
  show('privacy', today.signedIn && !preview);
  show('community', !preview);
  show('secondary');
  if (result) {
    presentEnd(result, stats);
    try {
      reveal = await api.ghosts();
      if (!element('end-panel').hidden) presentEnd(result, stats);
    } catch { status('Reopen this round to load the reveal.'); }
  } else if (today.closed) {
    set('instruction', 'This round has closed. Here is how the valley walked it.');
    show('today-link', Boolean(today.todayPost));
    show('times');
    set('par', errand.par ? seconds(errand.par) : '—');
    element('par').classList.remove('hidden-par');
    try {
      reveal = await api.ghosts();
      if (panel === 'draw') {
        showBest = true;
        marks = { ...useReveal(), route: undefined };
        map.draw(marks);
      }
    } catch { /* Rewind remains available. */ }
  } else if (!today.signedIn) {
    set('instruction', 'Sign in to Reddit to walk today’s round.');
  } else {
    show('times');
    show('controls');
    drawing = bindRoute(canvas, board, task, () => panel === 'draw', (stopped) => {
      void journeys.start();
      audio.unlock();
      paintRoute(stopped);
    });
    paintRoute();
  }
}

void start().catch((error: unknown) => {
  set('instruction', 'The valley map could not load.');
  status(describeError(error));
});
