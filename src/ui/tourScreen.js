const $ = (id) => document.getElementById(id);
const IDLE_MS = 3000; // the buttons fade out this long after the pointer last moved

/**
 * What a guided tour shows over the picture: the caption, a bar with its shots,
 * and buttons to pause and close it. `player()` gives the tour player
 * (createTourPlayer), `sound` is what plays its recording (createTourSound) and `view` is the element the scene is drawn in, where a drag looks round.
 */
export function createTourScreen({ player, sound, view }) {
  const root = $('tour');
  const parts = {
    black: $('tour-black'), caption: $('tour-caption'), figures: $('tour-figures'), note: $('tour-note'),
    bar: $('tour-bar'), fill: $('tour-fill'), clock: $('tour-clock'), pause: $('tour-pause'), close: $('tour-close'), sound: $('tour-sound'),
  };
  let idle = null;
  let failed = 0; // the timer that takes the message of a failure away
  const wake = () => {
    root.classList.remove('idle');
    clearTimeout(idle);
    idle = setTimeout(() => root.classList.add('idle'), IDLE_MS);
  };
  const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  const minutes = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  parts.pause.addEventListener('click', () => {
    player().toggle();
    parts.pause.blur();
  });
  parts.close.addEventListener('click', () => player().stop());
  parts.sound.addEventListener('click', () => {
    sound.toggle();
    parts.sound.blur();
  });
  // No frames are drawn while the tab is hidden: the picture stands still, and so must the sound.
  document.addEventListener('visibilitychange', () => { if (document.hidden) sound.hold(); });
  parts.bar.addEventListener('click', (e) => {
    const { line } = player();
    if (!line) return;
    const box = parts.bar.getBoundingClientRect();
    player().seek(((e.clientX - box.left) / box.width) * line.total);
  });

  // Before anything else hears them: while a tour runs, no other key does anything.
  window.addEventListener('keydown', (e) => {
    if (!player().active || e.ctrlKey || e.metaKey || e.altKey) return;
    const act = {
      ' ': () => player().toggle(), escape: () => player().stop(), arrowright: () => player().step(1), arrowleft: () => player().step(-1),
      m: () => sound.toggle(),
    }[e.key.toLowerCase()];
    // Tab and Enter still work the buttons.
    if (!act && (e.key === 'Tab' || e.key === 'Enter' || e.key.startsWith('F'))) return;
    e.stopImmediatePropagation();
    if (!act) return;
    e.preventDefault();
    if (e.key !== ' ' || !e.repeat) act();
    wake();
  }, true);

  // Dragging looks round, with one finger or the mouse; two fingers or the wheel go nearer or farther.
  const held = new Map();
  const spread = () => { const [a, b] = [...held.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  view.addEventListener('pointerdown', (e) => {
    if (!player().active) return;
    held.set(e.pointerId, { x: e.clientX, y: e.clientY });
    wake();
  });
  window.addEventListener('pointermove', (e) => {
    if (!player().active) return;
    if (e.pointerType === 'mouse') wake();
    const was = held.get(e.pointerId);
    if (!was) return;
    const at = { x: e.clientX, y: e.clientY };
    if (held.size === 1) {
      if (was.moving || Math.hypot(at.x - was.x, at.y - was.y) > 5) {
        player().look(at.x - was.x, at.y - was.y);
        held.set(e.pointerId, { ...at, moving: true });
      }
      return;
    }
    const wide = spread();
    held.set(e.pointerId, at);
    if (held.size === 2 && spread() > 0) player().zoom(wide / spread());
  });
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, (e) => held.delete(e.pointerId));
  view.addEventListener('wheel', (e) => {
    if (!player().active) return;
    e.preventDefault();
    player().zoom(Math.exp(e.deltaY * 0.001));
  }, { passive: false });

  let shownSound = null;
  function showSound(state) {
    if (state === shownSound) return;
    shownSound = state;
    const { sound: button } = parts;
    button.hidden = state === 'none';
    button.classList.toggle('off', state !== 'on');
    button.classList.toggle('blocked', state === 'blocked');
    const does = { on: 'Sound off', muted: 'Sound on', blocked: 'Tap for sound' }[state] ?? '';
    button.setAttribute('aria-label', does);
    button.title = `${does} (M)`;
  }

  return {
    show(name) {
      clearTimeout(failed);
      document.body.classList.add('touring');
      root.hidden = false;
      root.setAttribute('aria-label', name);
      for (const el of [parts.figures, parts.note]) set(el, '');
      set(parts.caption, 'Loading the tour…');
      parts.black.style.opacity = 1;
      showSound('none');
      wake();
    },
    /** Marks where each shot starts on the bar. */
    setShots({ starts, total }) {
      parts.bar.querySelectorAll('i').forEach((el) => el.remove());
      for (const s of starts.slice(1)) {
        const mark = document.createElement('i');
        mark.style.left = `${(100 * s) / total}%`;
        parts.bar.appendChild(mark);
      }
    },
    setState(state) {
      root.classList.toggle('paused', state === 'paused');
      parts.pause.setAttribute('aria-label', state === 'paused' ? 'Continue' : 'Pause');
      parts.pause.title = state === 'paused' ? 'Continue (Space)' : 'Pause (Space)';
    },
    update({ time, total, moment, figures, sound: heard }) {
      showSound(heard);
      parts.black.style.opacity = moment.black.toFixed(3);
      set(parts.caption, moment.caption);
      set(parts.figures, figures);
      set(parts.note, moment.shot.note ?? '');
      parts.fill.style.width = `${((100 * time) / total).toFixed(2)}%`;
      set(parts.clock, `${minutes(time)} / ${minutes(total)}`);
    },
    /** Says so for a moment, once the tour itself is gone. */
    fail() {
      this.show('Guided tour');
      set(parts.caption, 'The tour could not be loaded. Check the connection and try again.');
      failed = setTimeout(() => this.hide(), 4000);
    },
    hide() {
      clearTimeout(idle);
      clearTimeout(failed);
      held.clear();
      root.hidden = true;
      document.body.classList.remove('touring');
    },
  };
}
