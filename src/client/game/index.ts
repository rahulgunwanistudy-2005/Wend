import { WEEKDAYS } from '../../shared/engine/calendar';
import { boardFor } from '../../shared/engine/costs';
import { Runner, type Task } from '../../shared/engine/delivery';
import { ENGINE, NEW_TODAY, POWERS } from '../../shared/engine/errand';
import { decodeRoute } from '../../shared/engine/route';
import { unpack } from '../../shared/engine/snapshot';
import { VALLEY_KINDS, generateWorld, shortName } from '../../shared/engine/terrain';
import type { Edition, Stats, Walk, World } from '../../shared/engine/types';
import type { Attempt, Ghosts, Leader } from '../../shared/protocol';
import { api, navigate, openRound, preview, sharedRound } from './api';
import { closesAt, closesIn, localTime } from './clock';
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
const starText = (count: number) => '★'.repeat(count) + '☆'.repeat(3 - count);

function storage(key: string, value?: string) {
  try {
    if (value !== undefined) localStorage.setItem(key, value);
    return localStorage.getItem(key);
  } catch { return null; }
}

function muteLabel() {
  button('mute').setAttribute('aria-pressed', String(audio.muted));
  button('mute').setAttribute('aria-label', audio.muted ? 'Sound off' : 'Sound on');
}
muteLabel();
button('mute').addEventListener('click', () => {
  audio.toggle();
  audio.unlock();
  muteLabel();
});

function walk(board: ReturnType<typeof boardFor>, task: Task, route: readonly number[]) {
  const runner = new Runner(board, task);
  for (const tile of route.slice(1)) if (!runner.step(tile)) break;
  return runner;
}

// What the stars mean, without giving par away while the round is open.
const starNote = (count: number) => count === 3 ? 'You matched par, the best possible time.'
  : count === 2 ? 'Within 5% of par. A better line exists.' : 'Par is more than 5% faster. Try another order or a power.';

async function start() {
  const today = await api.today();
  const edition = today.edition;
  const world = today.world;
  const errand = edition.errand;
  const powers = errand.powers ?? [];
  const tier = unpack(edition.tiers);
  const board = boardFor(world, tier, errand.weather, errand.rules);
  const task: Task = errand;
  const name = (tile: number) => {
    const mark = world.landmarks.find((landmark) => landmark.tile === tile);
    return mark ? shortName(mark) : 'the path';
  };
  const archive = new Map<number, Edition>([[edition.day, edition]]);
  type Panel = 'draw' | 'sending' | 'result' | 'archive' | 'closed';
  let panel = 'draw' as Panel;
  let best: Walk | null = today.walk;
  let stats: Stats = today.stats;
  let reveal: Ghosts | undefined;
  let drawing: Drawing | undefined;
  let boardTab: 'today' | 'week' = 'today';
  let lastSent = '';
  const firstDay = edition.day === 1 || edition.weekday === 0;
  const route = () => drawing?.route() ?? [errand.start];
  // No other lines on the map while the round is open: only yours.
  let marks: Marks = { route: [errand.start] };
  let historyToken = 0;
  let animationToken = 0;
  let historyRunning = false;

  function drawEdition(next: Edition, nextWorld: World = world) {
    map.set(nextWorld, next);
    map.draw(marks);
    set('title', `${sharedRound ? 'All of Reddit · ' : ''}${WEEKDAYS[next.weekday]} · Day ${next.day} · ${nextWorld.name}`);
    canvas.setAttribute('aria-label', `${VALLEY_KINDS[nextWorld.valley.kind]} map of ${nextWorld.name}.`);
  }

  function chips(state: number[], taken: boolean[]) {
    element('parcels').replaceChildren(...errand.parcels.map((parcel, i) => {
      const item = document.createElement('li');
      const phase = state[i] === 2 ? 'delivered' : state[i] === 1 ? 'carried' : parcel.from === null ? 'waiting' : 'waiting-pickup';
      item.className = `chip ${phase}`;
      const tag = document.createElement('b');
      tag.textContent = state[i] === 2 ? '✓' : String(i + 1);
      const text = document.createElement('span');
      text.textContent = parcel.from === null || state[i] !== 0 ? name(parcel.to) : `${name(parcel.from)} → ${name(parcel.to)}`;
      item.title = `${parcel.item}: ${parcel.from === null ? 'from A' : `from ${name(parcel.from)}`} to ${name(parcel.to)}`;
      item.append(tag, text);
      if (parcel.opens && errand.rules.hours && state[i] !== 2) {
        const when = document.createElement('span');
        when.className = 'when';
        when.textContent = clock(parcel.opens);
        item.append(when);
      }
      return item;
    }));
    element('powers').replaceChildren(...powers.map((entry, i) => {
      const item = document.createElement('li');
      item.className = `chip${taken[i] ? ' taken' : ''}`;
      const tag = document.createElement('b');
      tag.textContent = taken[i] ? '✓' : entry.kind === 'clock' ? '◷' : entry.kind === 'swift' ? '∩' : '◎';
      const text = document.createElement('span');
      text.textContent = POWERS[entry.kind].short;
      item.title = `${POWERS[entry.kind].name}: ${POWERS[entry.kind].text}`;
      item.append(tag, text);
      return item;
    }));
    show('powers', powers.length > 0);
  }

  // Said over the map, where the player is looking: a door reached before its
  // parcel was collected, or B reached with work left.
  function advice(tiles: number[], runner: ReturnType<typeof walk>) {
    const last = tiles.at(-1);
    if (tiles.length < 2 || runner.finished || last === undefined) return '';
    const early = errand.parcels.findIndex((parcel, i) => parcel.to === last && parcel.from !== null && runner.status[i] === 0);
    if (early >= 0) {
      const parcel = errand.parcels[early];
      return `Parcel ${early + 1} isn’t with you yet. Collect it at ${name(parcel.from!)} first, then bring it to ${name(parcel.to)}.`;
    }
    if (last !== errand.goal) return '';
    const left = errand.parcels.map((parcel, i) => runner.status[i] === 2 ? '' : runner.status[i] === 1
      ? `parcel ${i + 1} is with you, take it to ${name(parcel.to)}`
      : parcel.from === null ? `parcel ${i + 1} still goes to ${name(parcel.to)}`
        : `parcel ${i + 1} is waiting at ${name(parcel.from)} for ${name(parcel.to)}`).filter(Boolean);
    if (left.length === 1) return `Not finished: ${left[0]}. Undo back to fix it, then end at B.`;
    const doors = errand.parcels.filter((_, i) => runner.status[i] !== 2).map((parcel) => name(parcel.to));
    return `Not finished: ${left.length} parcels still to deliver (${doors.join(', ')}). Undo back to fix it, then end at B.`;
  }

  function nudge(text: string) {
    set('nudge', text);
    show('nudge', Boolean(text));
  }

  function showBest() {
    set('best', best ? seconds(best.time) : '—');
    element('best').title = best ? `${starText(best.stars)} · ${best.tries ?? 1} ${best.tries === 1 ? 'run' : 'runs'}` : '';
  }

  function paint(stopped = false) {
    const tiles = route();
    const runner = walk(board, task, tiles);
    marks = { route: tiles, status: runner.status, taken: runner.taken };
    map.draw(marks);
    chips(runner.status, runner.taken);
    if (stopped && runner.stops.length) {
      const stop = runner.stops.at(-1)!;
      audio.play(stop.delivered.length ? 'paper' : stop.power !== undefined ? 'bell' : 'dirt');
      if (stop.wait) status(`You wait ${seconds(stop.wait)} for the door at ${name(stop.tile)} to open.`);
      else if (stop.power !== undefined) status(`${POWERS[powers[stop.power].kind].name}: ${POWERS[powers[stop.power].kind].text}.`);
      else status();
    }
    set('estimate', seconds(runner.score));
    if (tiles.length > 1) show('rule', false);
    nudge(advice(tiles, runner));
    const left = errand.parcels.length - runner.delivered;
    const carrying = errand.rules.capacity < errand.parcels.length ? ` Carrying ${runner.carried} of ${errand.rules.capacity}.` : '';
    set('instruction', runner.finished ? 'Locking in your run…' : left
      ? `Draw from A. ${left} to deliver, then finish at B.${carrying}` : 'All delivered. Finish at B.');
    if (runner.finished && panel === 'draw') {
      const key = tiles.join(',');
      if (key !== lastSent) {
        lastSent = key;
        void submit(tiles);
      }
    }
  }

  async function submit(tiles: number[]) {
    panel = 'sending';
    status();
    audio.unlock();
    let attempt: Attempt;
    try {
      attempt = await api.walk(edition.day, tiles);
    } catch (error) {
      panel = 'draw';
      lastSent = '';
      set('instruction', 'Your run was not saved.');
      status(`${describeError(error)} Undo the last step and finish again to retry.`);
      return;
    }
    void journeys.progress(.5, 'walk');
    best = attempt.walk;
    stats = attempt.stats;
    showBest();
    audio.play('bell');
    panel = 'result';
    set('result-time', seconds(attempt.time));
    set('result-stars', starText(attempt.stars));
    element('result-stars').setAttribute('aria-label', `${attempt.stars} of 3 stars`);
    const runs = attempt.walk.tries ?? 1;
    const verdict = attempt.improved
      ? `${runs > 1 ? 'New best!' : 'Locked in as your best.'} Run ${runs} today.`
      : `Run ${runs} today. Your best is still ${seconds(attempt.walk.time)} ${starText(attempt.walk.stars)}.`;
    set('result-note', `${verdict} ${starNote(attempt.stars)}`);
    set('instruction', '');
    show('result');
    show('share', !preview);
    void journeys.end(attempt.stars);
    try {
      reveal = await api.ghosts();
      const rank = reveal.rank ? ` You are #${reveal.rank} of ${reveal.walkers} ${sharedRound ? 'across Reddit ' : ''}today.` : '';
      set('result-note', `${verdict}${rank} ${starNote(attempt.stars)}`);
      renderBoard();
    } catch { /* The leaderboard can load later. */ }
  }

  function again() {
    panel = 'draw';
    show('result', false);
    status();
    lastSent = '';
    drawing?.reset();
    canvas.focus({ preventScroll: true });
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
    set('board-note', !rows.length ? 'No runs yet.' : boardTab === 'today'
      ? 'Best run per player. Ties go to whoever set the time first.'
      : 'Up to 100 points a day for your best run. The week’s leader earns Pathfinder flair.');
    const credit = stats.pathfinders ? 'Wear Pathfinder flair' : stats.trails ? 'Wear Trailblazer flair' : stats.names ? 'Wear Lanewright flair' : '';
    show('flair', !preview && !sharedRound && Boolean(credit));
    set('flair', credit);
  }

  async function toggleBoard() {
    const open = element('boards').hidden;
    show('boards', open);
    set('show-board', open ? 'Hide leaderboard' : 'Leaderboard');
    if (open && !reveal) {
      try { reveal = await api.ghosts(); } catch (error) { status(describeError(error)); }
    }
    renderBoard();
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
    set('archive-label', `Day ${day} of ${today.currentDay} · ${WEEKDAYS[selection.weekday]} in ${valley.name} · ${lanes} lane tiles`);
  }

  async function archiveRequest(day: number) {
    try { await loadArchive(day); } catch (error) { status(describeError(error)); }
  }

  let resume: Panel = 'draw';
  function openRewind() {
    if (panel === 'sending' || panel === 'archive') return;
    resume = panel;
    panel = 'archive';
    for (const id of ['result', 'boards', 'closed', 'rule', 'readout', 'chips']) show(id, false);
    show('archive-panel');
    set('instruction', '');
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
    status();
    panel = resume;
    show('readout');
    show('chips');
    drawEdition(edition);
    if (panel === 'closed') return presentClosed();
    show('result', panel === 'result');
    paint();
  }

  function presentClosed() {
    panel = 'closed';
    show('closed');
    const moved = (sharedRound || Boolean(today.todayPost)) && today.currentDay !== edition.day;
    show('today-link', moved);
    set('today-link', `Play Day ${today.currentDay}`);
    show('closes', false);
    nudge('');
    set('instruction', '');
    set('closed-note', `Day ${edition.day} is over. It closed at ${localTime(closesAt(edition.date))} your time (midnight UTC).` +
      (moved ? ` Day ${today.currentDay} is open now.` : '') +
      ` Day ${edition.day}’s par was ${errand.par ? seconds(errand.par) : '—'}` +
      (best ? `, and your best was ${seconds(best.time)} ${starText(best.stars)}.` : '.'));
    marks = { route: best ? decodeRoute(best.route) : undefined, status: errand.parcels.map(() => 2) };
    map.draw(marks);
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
    void archiveRequest(Number(slider.value));
  });

  const menu = (open: boolean) => {
    show('menu-sheet', open);
    button('menu').setAttribute('aria-expanded', String(open));
  };
  button('menu').addEventListener('click', () => menu(element('menu-sheet').hidden));
  button('menu-close').addEventListener('click', () => menu(false));
  element('menu-sheet').addEventListener('click', (event) => { if (event.target === element('menu-sheet')) menu(false); });
  button('rewind').addEventListener('click', () => { menu(false); openRewind(); });
  button('exit-history').addEventListener('click', closeRewind);
  button('again').addEventListener('click', again);
  button('show-board').addEventListener('click', () => void toggleBoard());
  button('clear').addEventListener('click', () => { if (panel === 'draw') { drawing?.reset(); status(); } });
  button('undo').addEventListener('click', () => { if (panel === 'draw') { drawing?.undo(); status(); } });
  button('today-link').addEventListener('click', () => {
    if (sharedRound) openRound(true);
    else if (today.todayPost) void navigate(today.todayPost);
  });
  let bestShown = false;
  button('show-best').addEventListener('click', () => {
    bestShown = !bestShown;
    set('show-best', bestShown ? 'Hide the best route' : 'Show the best route');
    marks = { ...marks, best: bestShown ? decodeRoute(errand.best) : undefined };
    map.draw(marks);
  });
  button('tab-today').addEventListener('click', () => { boardTab = 'today'; renderBoard(); });
  button('tab-week').addEventListener('click', () => { boardTab = 'week'; renderBoard(); });
  button('share').addEventListener('click', async () => {
    if (today.naming) return navigate(today.naming);
    button('share').disabled = true;
    try {
      const { url } = await api.share();
      status('Your best run was shared.');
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

  // The day's new rule, once per day, over the top of the map.
  const rule = NEW_TODAY[edition.weekday];
  const ruleKey = `wend-rule:${edition.date}`;
  if (!today.closed && !storage(ruleKey)) {
    set('rule-title', firstDay ? `New valley · ${rule.title}.` : `New today · ${rule.title}.`);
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
  chips(errand.parcels.map(() => 0), powers.map(() => false));
  showBest();
  void journeys.ready();
  void document.fonts.ready.then(() => { drawEdition(edition); map.draw(marks); });
  show('preview-note', preview);
  set('build', `Round engine ${errand.engine ?? 1} · client ${ENGINE}`);
  if (today.closed) {
    presentClosed();
  } else if (!today.signedIn) {
    set('instruction', 'Sign in to Reddit to play today’s round.');
  }
  if (!today.closed && !preview) {
    const tick = () => {
      set('closes', Date.now() >= closesAt(edition.date)
        ? 'This round has just closed. Reopen the post to see how it ended and play the next one.'
        : closesIn(edition.date));
    };
    show('closes');
    tick();
    setInterval(tick, 30_000);
  }
  // The round all of Reddit shares: a way across from either side, and on the
  // shared side, yesterday's results once that day has closed.
  if (!preview) {
    if (sharedRound) {
      set('switch-round', '← Back to this community’s round');
      show('switch-round');
      if (today.currentDay > 1) void showYesterday(today.currentDay - 1);
    } else {
      void api.redditRound().then((info) => {
        if (!info.available) return;
        const players = info.players ? ` · ${info.players} playing` : '';
        set('switch-round', `Play the all-Reddit round${players} →`);
        show('switch-round');
      }).catch(() => undefined);
    }
    button('switch-round').addEventListener('click', () => openRound(!sharedRound));
  }

  async function showYesterday(day: number) {
    try {
      const results = await api.ghosts(day);
      const list = element('yesterday-board');
      list.replaceChildren(...results.leaders.map((row) => {
        const item = document.createElement('li');
        if (row.you) item.className = 'you';
        const who = document.createElement('span');
        who.textContent = `u/${row.name}`;
        const score = document.createElement('span');
        score.className = 'score';
        score.textContent = `${seconds(row.time)} ${'★'.repeat(row.stars)}`;
        item.append(who, score);
        return item;
      }));
      set('yesterday-title', `Day ${day} across Reddit`);
      set('yesterday-note', results.walkers
        ? `${results.walkers} ${results.walkers === 1 ? 'player' : 'players'}. Par was ${seconds(results.par)}.${results.rank ? ` You placed #${results.rank}.` : ''}`
        : `No one finished Day ${day}. Par was ${seconds(results.par)}.`);
      show('yesterday');
    } catch { /* Yesterday's board is a bonus; today's round still plays. */ }
  }

  if (!today.closed && today.signedIn) {
    show('tools');
    drawing = bindRoute(canvas, board, task, () => panel === 'draw', (stopped) => {
      void journeys.start();
      audio.unlock();
      if (panel === 'result') again();
      paint(stopped);
    });
    paint();
  }
}

void start().catch((error: unknown) => {
  set('instruction', 'The valley map could not load.');
  status(describeError(error));
});
