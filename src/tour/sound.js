const APART_S = 0.2; // sound and picture may drift this far apart before the sound is set right
// A moment of silence. Safari lets a page play sound later only through an element that played in a click.
const SILENCE = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACAgA==';

/**
 * The sound of a guided tour: one recording as long as the tour, narrator and all. The
 * picture leads and the sound follows it, so it pauses, jumps and goes on with the tour.
 * Without a recording, or if it cannot be had, the tour plays silently.
 * `audio` is an <audio> element, `fetchFile(url)` gives a Response.
 */
export function createTourSound({ audio, fetchFile = (url) => fetch(url) }) {
  let source = null; // the recording's own address in memory, once it is there
  let loads = 0;
  let blocked = false; // the browser lets it sound only after a tap
  let starting = false;

  function start() {
    starting = true;
    Promise.resolve(audio.play())
      .catch((err) => {
        if (err.name === 'NotAllowedError') blocked = true;
        else if (err.name !== 'AbortError') console.warn('The tour’s sound does not play', err);
      })
      .finally(() => { starting = false; });
  }

  return {
    /** 'none' (there is no sound), 'on', 'muted', or 'blocked' (until the viewer taps for it). */
    get state() {
      if (!source) return 'none';
      if (audio.muted) return 'muted';
      return blocked ? 'blocked' : 'on';
    },

    /** In the click that starts a tour, before anything is loaded: asks the browser to let it sound. */
    unlock() {
      blocked = false;
      audio.src = SILENCE;
      Promise.resolve(audio.play()).catch(() => {}); // refused: start() finds out again
    },

    /** Fetches the recording at `url`. Never fails: without it there is no sound. */
    async load(url) {
      const mine = ++loads;
      if (!url) return;
      try {
        const res = await fetchFile(url);
        if (!res.ok) throw new Error(`${res.status} ${url}`);
        // Kept whole in memory, as not every server lets a browser jump about in a file.
        const blob = await res.blob();
        if (mine !== loads) return; // closed meanwhile
        source = URL.createObjectURL(blob);
        audio.src = source;
      } catch (err) {
        console.warn('The tour’s sound could not be loaded', err);
      }
    },

    /** Each frame: the tour is at `time` (seconds), and `running` or held still. */
    follow(time, running) {
      if (!source) return;
      if (!running || blocked) {
        if (!audio.paused) audio.pause();
        return;
      }
      if (audio.ended && time >= audio.duration - APART_S) return;
      if (!audio.seeking && Math.abs(audio.currentTime - time) > APART_S) audio.currentTime = time;
      if (audio.paused && !starting) start();
    },

    /** The button: off and on, or the tap that lets it sound. */
    toggle() {
      if (blocked) {
        blocked = false;
        audio.muted = false;
        start(); // in the tap itself
      } else audio.muted = !audio.muted;
    },

    /** Holds it while the picture stands still by itself, as on a hidden tab. */
    hold() {
      if (source && !audio.paused) audio.pause();
    },

    stop() {
      loads++;
      audio.pause();
      audio.removeAttribute('src');
      if (source) URL.revokeObjectURL(source);
      source = null;
    },
  };
}
