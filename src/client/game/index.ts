import { costs } from '../../shared/engine/costs';
import { shortest } from '../../shared/engine/pathfind';
import { decodeRoute, routeTime, stepCost } from '../../shared/engine/route';
import { unpack } from '../../shared/engine/snapshot';
import { generateWorld } from '../../shared/engine/terrain';
import type { Edition, Stats, Walk } from '../../shared/engine/types';
import { villagers } from '../../shared/engine/villagers';
import { errandTitle } from '../../shared/engine/village';
import type { Ghosts } from '../../shared/protocol';
import { api, navigate, preview } from './api';
import { sounds } from './audio';
import { bindRoute } from './input';
import { journeys } from './journeys';
import { createMap, type Marks } from './render';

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

async function start() {
  const today = await api.today();
  const world = generateWorld(today.seed);
  const edition = today.edition;
  const errand = edition.errand;
  const tier = unpack(edition.tiers);
  const grid = costs(world, tier, errand.weather);
  const origin = world.landmarks.find((landmark) => landmark.tile === errand.start)!;
  const goal = world.landmarks.find((landmark) => landmark.tile === errand.goal)!;
  const route = [errand.start];
  const archive = new Map<number, Edition>([[edition.day, edition]]);
  let panel: 'draw' | 'walking' | 'end' | 'archive' = 'draw';
  let result = today.walk;
  let stats = today.stats;
  let reveal: Ghosts | undefined;
  const earlyVillagers = edition.day === 1 ? villagers(world, tier, errand, 1) : undefined;
  const drawingMarks = () => ({ route, villagers: earlyVillagers });
  let marks: Marks = drawingMarks();
  let currentMap = edition;
  let historyToken = 0;
  let animationToken = 0;
  let boardVersion = 0;
  let historyRunning = false;
  let remainingPrompt = !today.walk && !today.closed && !storage('wend-map-hint');

  function drawEdition(next: Edition) {
    currentMap = next;
    map.set(world, next);
    map.draw(marks);
    set('edition-number', `Day ${next.day}`);
    set('edition-date', new Intl.DateTimeFormat(undefined, {
      month: 'long', day: 'numeric', timeZone: 'UTC',
    }).format(new Date(next.date + 'T00:00:00Z')));
    set('errand', errandTitle(world, next));
    set('weather', { clear: 'Clear ground', rain: 'Rain · muddy banks', snow: 'Snow · paths under cover' }[next.errand.weather]);
    const from = world.landmarks.find((mark) => mark.tile === next.errand.start)?.name ?? 'Start';
    const to = world.landmarks.find((mark) => mark.tile === next.errand.goal)?.name ?? 'Finish';
    element('from').lastChild!.textContent = ` ${from}`;
    element('to').lastChild!.textContent = ` ${to}`;
  }

  function count() {
    const count = today.players + Number(Boolean(result) && !today.walk);
    set('people', preview ? `${today.players - Number(Boolean(today.walk))} simulated walks` :
      `${count} ${count === 1 ? 'walk' : 'walks'}`);
  }

  function paintRoute() {
    boardVersion++;
    if (remainingPrompt) {
      remainingPrompt = false;
      storage('wend-map-hint', 'seen');
    }
    marks = drawingMarks();
    map.draw(marks);
    const latest = route.at(-1);
    const ready = latest === errand.goal && route.length > 1;
    set('estimate', seconds(routeTime(grid, route)));
    set('instruction', ready ? 'Your route is ready.' : 'Drag a path. Then walk it.');
    button('walk').disabled = !ready || !today.signedIn || today.closed || panel !== 'draw';
  }

  function useReveal(progress = 1): Marks {
    const read = (routes?: string[]) => routes?.map((code) => decodeRoute(code) ?? []);
    return {
      route: result ? decodeRoute(result.route) : undefined,
      people: read(reveal?.people),
      villagers: read(reveal?.villagers),
      heat: reveal && progress > .4 ? unpack(reveal.heat) : undefined,
      ghostProgress: progress,
    };
  }

  function presentEnd(walk: Walk, score: Stats) {
    panel = 'end';
    show('draw-panel', false);
    show('end-panel');
    show('secondary');
    set('stars', '★'.repeat(walk.stars) + '☆'.repeat(3 - walk.stars));
    element('stars').setAttribute('aria-label', `${walk.stars} out of 3 stars`);
    set('result-time', seconds(walk.time));
    set('result-par', seconds(errand.par));
    const faster = reveal?.fasterThan;
    show('comparison', faster !== null && faster !== undefined);
    if (faster !== null && faster !== undefined) set('comparison', preview
      ? `Faster than ${faster}% of simulated walks.` : `Faster than ${faster}% of the other walkers.`);
    set('streak', readableDays(score.lastDay >= today.currentDay - 1 ? score.streak : 0));
    set('village-streak', readableDays(edition.villageStreak));
    const credit = score.trails ? `Trailblazer · ${score.trails} ${score.trails === 1 ? 'lane' : 'lanes'} you helped wear in` :
      score.names ? `Lanewright · ${score.names} named ${score.names === 1 ? 'lane' : 'lanes'}` : '';
    show('credit', Boolean(credit));
    set('credit', credit);
    show('share', !preview || today.currentDay > 1);
    show('flair', !preview && Boolean(credit));
    set('share', preview ? 'Rewind the village' : today.naming ? 'Name the new lane' : 'Share your walk');
    if (!preview && !today.naming) button('share').title = 'Post your walk as a Reddit comment';
    set('flair', score.trails ? 'Wear Trailblazer flair' : 'Wear Lanewright flair');
    marks = useReveal();
    map.draw(marks);
    count();
  }

  async function replay(walk: Walk) {
    panel = 'walking';
    show('secondary', false);
    show('controls', false);
    const drawn = decodeRoute(walk.route) ?? [];
    let elapsed = 0;
    const stops = drawn.map((tile, index) => {
      elapsed += index ? stepCost(grid, drawn[index - 1], tile) : 0;
      return elapsed;
    });
    let previous = -1;
    set('instruction', 'Walking your route…');
    const ghostRequest = api.ghosts().catch(() => undefined);
    await nextFrame(4300, (progress) => {
      const time = Math.min(walk.time, walk.time * progress);
      let index = 0;
      while (index + 1 < stops.length && stops[index + 1] <= time) index++;
      const fraction = index + 1 < stops.length ? (time - stops[index]) / (stops[index + 1] - stops[index]) : 0;
      if (index > previous && !reducedMotion.matches) audio.play(tier[drawn[index]] ? 'dirt' : 'step');
      previous = index;
      set('estimate', seconds(Math.round(time)));
      marks = { route: drawn, walker: index + fraction };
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
      status('Your walk was recorded. Reopen this edition to reload the route reveal.');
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
    drawEdition(selection);
    const ground = unpack(selection.tiers);
    const lanes = ground.filter((tile) => tile === 2).length;
    const bridges = ground.filter((tile) => tile === 3).length;
    set('archive-label', `Day ${day} of ${today.currentDay} · ${lanes} lane tiles · ${bridges} bridge tiles`);
  }

  async function archiveRequest(day: number) {
    try { await loadArchive(day); }
    catch (error) { status(describeError(error)); }
  }

  function openRewind() {
    if (panel === 'walking') return;
    panel = 'archive';
    boardVersion++;
    show('draw-panel', false);
    show('end-panel', false);
    show('archive-panel');
    show('secondary', false);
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
    if (result) presentEnd(result, stats);
    else {
      panel = 'draw';
      show('draw-panel');
      marks = drawingMarks();
    }
    drawEdition(edition);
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
    for (let day = 1; day <= today.currentDay && animationToken === token; day++) {
      await archiveRequest(day);
      if (day < today.currentDay) await new Promise((resolve) => setTimeout(resolve, reducedMotion.matches ? 460 : 240));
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

  button('walk').addEventListener('click', async () => {
    if (panel !== 'draw' || button('walk').disabled) return;
    panel = 'walking';
    button('walk').disabled = true;
    button('clear').disabled = true;
    status();
    audio.unlock();
    try {
      const response = await api.walk(edition.day, route);
      result = response.walk;
      stats = response.stats;
      void journeys.progress(.5, 'walk');
    } catch (error) {
      panel = 'draw';
      button('clear').disabled = false;
      paintRoute();
      status(describeError(error));
      return;
    }
    await replay(result);
  });
  button('clear').addEventListener('click', () => {
    if (panel !== 'draw') return;
    route.splice(1);
    paintRoute();
    status();
  });
  button('today-link').addEventListener('click', () => {
    if (today.todayPost) void navigate(today.todayPost);
  });

  button('share').addEventListener('click', async () => {
    if (preview) return openRewind();
    if (today.naming) return navigate(today.naming);
    button('share').disabled = true;
    try {
      const { url } = await api.share();
      set('share', 'Open your comment');
      status('Your walk was shared.');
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

  canvas.setAttribute('aria-label', `Village map. A is ${origin.name}. B is ${goal.name}. Move with arrow keys or Q, E, Z and C for diagonals. Backspace erases the last step.`);
  drawEdition(edition);
  count();
  void journeys.ready();
  if (earlyVillagers && !result && !today.closed) set('people', 'Faint lines show villagers');
  void document.fonts.ready.then(() => drawEdition(currentMap));
  show('preview-note', preview);
  show('privacy', today.signedIn);
  show('community', !preview);
  show('secondary', today.currentDay > 1 || !preview);
  set('par', seconds(errand.par));
  if (result) {
    presentEnd(result, stats);
    try {
      reveal = await api.ghosts();
      if (!element('end-panel').hidden) presentEnd(result, stats);
    } catch { status('Reopen this edition to reload the route reveal.'); }
  } else if (today.closed) {
    set('instruction', 'This day’s errand has closed.');
    show('today-link', Boolean(today.todayPost));
    try {
      reveal = await api.ghosts();
      if (panel === 'draw') { marks = useReveal(); map.draw(marks); }
    } catch { /* Rewind remains available. */ }
  } else if (!today.signedIn) {
    set('instruction', 'Sign in to Reddit to record your walk.');
  } else {
    show('times');
    show('controls');
    set('instruction', 'Drag a path. Then walk it.');
    bindRoute(canvas, grid, errand.start, route,
        () => panel === 'draw', () => {
        void journeys.start();
        audio.unlock();
        if (remainingPrompt) { audio.play('paper'); audio.play('bird'); }
        paintRoute();
      });
    if (remainingPrompt && !reducedMotion.matches) {
      const hinted = shortest(grid, errand.start, errand.goal)?.route.slice(0, 4);
      const version = boardVersion;
      if (hinted) void nextFrame(1200, (progress) => {
        if (boardVersion !== version) return;
        marks = { ...drawingMarks(), hint: progress < 1 ? hinted.slice(0, Math.max(2, Math.ceil(progress * 4))) : undefined };
        map.draw(marks);
      });
    }
  }
}

void start().catch((error: unknown) => {
  set('instruction', 'The village map could not load.');
  status(describeError(error));
});
