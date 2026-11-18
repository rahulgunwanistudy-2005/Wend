export function sounds() {
  let engine: AudioContext | undefined;
  let quiet = false;
  try { quiet = localStorage.getItem('wend-mute') === '1'; } catch { /* Storage may be unavailable. */ }

  return {
    get muted() { return quiet; },
    toggle() {
      quiet = !quiet;
      try { localStorage.setItem('wend-mute', quiet ? '1' : '0'); } catch { /* Current page still works. */ }
      return quiet;
    },
    unlock() {
      if (quiet) return;
      try {
        engine ??= new AudioContext();
        if (engine.state === 'suspended') void engine.resume().catch(() => {});
      } catch { /* Audio is optional in embedded browsers. */ }
    },
    play(kind: 'step' | 'dirt' | 'paper' | 'bell' | 'bird') {
      if (quiet || engine?.state !== 'running') return;
      const context = engine;
      const tone = context.createOscillator();
      const level = context.createGain();
      const start = context.currentTime;
      const duration = kind === 'bell' ? .48 : kind === 'bird' ? .16 : .065;
      tone.type = kind === 'step' || kind === 'dirt' ? 'triangle' : 'sine';
      tone.frequency.setValueAtTime({ step: 113, dirt: 151, paper: 212, bell: 784, bird: 1240 }[kind], start);
      tone.frequency.exponentialRampToValueAtTime({ step: 61, dirt: 92, paper: 105, bell: 771, bird: 1920 }[kind], start + duration);
      level.gain.setValueAtTime(.0001, start);
      level.gain.linearRampToValueAtTime(kind === 'bird' ? .014 : .06, start + .015);
      level.gain.exponentialRampToValueAtTime(.0001, start + duration);
      tone.connect(level).connect(context.destination);
      tone.start(start);
      tone.stop(start + duration + .01);
    },
  };
}
