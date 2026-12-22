// A guided tour's timetable: shots one after another, each a number of seconds
// long, joined by a dip to black. Pure logic: the same moment of the tour always
// gives the same picture, so it can be paused, wound back and tested anywhere.

const DIP_SECONDS = 0.45; // the picture darkens this long before a cut, and brightens as long after it

/**
 * `shots`: [{ seconds, captions: [{ at, text }], cutIn (false: runs on from
 * the shot before without a dip), … }]; a caption shows from `at` seconds into
 * its shot until the next one.
 */
export function createTimeline(shots) {
  const starts = [];
  let total = 0;
  for (const s of shots) {
    starts.push(total);
    total += s.seconds;
  }

  const indexAt = (time) => {
    let i = shots.length - 1;
    while (i > 0 && time < starts[i]) i--;
    return i;
  };
  const dips = (i) => i === shots.length || shots[i].cutIn !== false;

  return {
    shots,
    starts,
    total,
    /** The moment `time` (seconds): its shot, how far into it (`local`, seconds; `u`, 0 to 1), how black the picture is, and the caption. */
    at(time) {
      const t = Math.min(total, Math.max(0, time));
      const index = indexAt(t);
      const shot = shots[index];
      const local = t - starts[index];
      const left = shot.seconds - local;
      let black = 0;
      if (dips(index)) black = Math.max(black, 1 - local / DIP_SECONDS);
      if (dips(index + 1)) black = Math.max(black, 1 - left / DIP_SECONDS);
      const caption = shot.captions.findLast((c) => local >= c.at)?.text ?? '';
      return { index, shot, local, u: Math.min(1, local / shot.seconds), black, caption };
    },
    /** Where the arrow keys go from `time`: the next shot's start, or this one's (the one before's within its first moments). Null past the last. */
    step(time, dir) {
      const i = indexAt(time);
      if (dir > 0) return i + 1 < shots.length ? starts[i + 1] : null;
      return time - starts[i] > 2 || i === 0 ? starts[i] : starts[i - 1];
    },
  };
}
