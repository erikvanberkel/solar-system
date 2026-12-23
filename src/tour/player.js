import { createTimeline } from './timeline.js';
import { ease, withTurn } from './pose.js';
import { pushOutside } from '../camera/flight.js';
import { add, sub } from '../astro/vec3.js';
import { MAX_FRAME_DT } from '../astro/time.js';

const BACK_SECONDS = 0.9; // the view turns back to the tour's own when it goes on
const RAD_PER_PX = 0.005;
const CLEAR_OF_BODIES = 1.03; // how close to a body's centre the viewer may turn the camera, in its radii
const SHOTS_AHEAD = 3; // sharp maps are fetched this many shots before the one that needs them
const SHARP_WAIT_MS = 8000; // the tour starts without the first ones if they take longer
const NO_TURN = { yaw: 0, pitch: 0, zoom: 1 };

/**
 * Plays a guided tour: takes over the clock, the scale and the camera, and shows
 * the shots one after another with their captions. `tour` is
 * { name, minutes, sound (the address of its recording, if it has one), prepare() → Promise, shots(), enter(shot), place(originKm, moment),
 *   end(), cancel() (instead of end, when it is closed or fails before its first shot: prepare may still be busy) }; a shot is
 * { id, seconds, captions, scale (0, or 1 unless given), lines (whether to draw orbits, paths and names),
 *   bodies (whose sharp maps it needs), jd(u), pose(u, aspect), line(u, jd) (the figures under the caption), note, sky(u) (how bright the stars are, 0 to 1) }.
 * All of a shot follows from how far into it the tour is, so the tour can be
 * paused, wound back and looked round in. `hooks` are the parts of the app it
 * steers: { setLines(on: true, false or null for as it was), sharpen(ids, idsNext) → Promise,
 * setSky(share), aspect(), nextFrame() → Promise }; `screen` the captions and buttons (createTourScreen),
 * `sound` what plays the recording (createTourSound).
 */
export function createTourPlayer({ clock, controller, world, scale, screen, sound, hooks }) {
  let tour = null;
  let line = null; // the timetable
  let state = 'off'; // 'off', 'loading', 'playing' or 'paused'
  let run = 0; // counts plays and stops, so that a play closed while it loads knows
  let time = 0;
  let now = null; // the moment shown
  let before = null; // the app as it was
  let turn = { ...NO_TURN };
  let turning = 0; // seconds left of turning back

  /** The viewer's turn as it is now: eased back, not snapped, when the tour goes on. */
  function turnNow() {
    if (state !== 'playing') return turn;
    const k = ease(turning / BACK_SECONDS);
    return { yaw: turn.yaw * k, pitch: turn.pitch * k, zoom: turn.zoom ** k };
  }

  function poseNow() {
    let pose = now.shot.pose(now.u, hooks.aspect());
    if (state !== 'playing' || turning > 0) {
      const turned = withTurn(pose, turnNow());
      if (pose.clear) turned.at = pose.clear(turned.at);
      else if (turned !== pose) {
        const from = world.positionKm(pose.focus);
        const bodies = [...world.views].filter(([, v]) => v.spin).map(([id]) => ({ centerKm: world.positionKm(id), radiusKm: world.radiusKm(id) }));
        turned.at = sub(pushOutside(add(from, turned.at), bodies, CLEAR_OF_BODIES), from);
      }
      pose = turned;
    }
    return pose;
  }

  /** This shot's sharp maps, and those of the next ones ahead of time. */
  const sharpenFrom = (index) => hooks.sharpen(
    line.shots[index].bodies, line.shots.slice(index + 1, index + 1 + SHOTS_AHEAD).flatMap((s) => s.bodies),
  );

  function show() {
    const last = now;
    now = line.at(time);
    if (now.index !== last?.index) {
      hooks.setLines(now.shot.lines);
      if (state !== 'loading') sharpenFrom(now.index);
      tour.enter?.(now.shot);
    }
    clock.jd = now.shot.jd(now.u);
    scale.jump(now.shot.scale);
    hooks.setSky(now.shot.sky?.(now.u) ?? 1);
  }

  /**
   * Behind the black of the loading screen: draws every shot, near its start and at
   * its end, so that whatever the graphics card has to make ready for it is ready
   * before it is watched, and waits for the first sharp maps.
   */
  async function warmUp(from, closed) {
    const sharp = sharpenFrom(line.at(from).index);
    for (const [i, shot] of line.shots.entries()) {
      for (const at of [0.3 * shot.seconds, shot.seconds - 0.001]) {
        time = line.starts[i] + at;
        show();
        await hooks.nextFrame();
        if (closed()) return;
      }
    }
    await new Promise((done) => {
      const timer = setTimeout(done, SHARP_WAIT_MS);
      Promise.resolve(sharp).finally(() => { clearTimeout(timer); done(); });
    });
  }

  function faceAhead() {
    turn = { ...NO_TURN };
    turning = 0;
  }

  const running = () => state === 'playing' || state === 'paused';

  function setState(next) {
    state = next;
    screen.setState(next);
  }

  function stop() {
    if (state === 'off') return;
    run++;
    const ended = tour, begun = !!line;
    setState('off');
    screen.hide();
    sound.stop();
    tour = null;
    if (!begun) { // it was still loading, and had touched nothing yet
      ended.cancel?.();
      return;
    }
    controller.direct(null);
    scale.jump(before.scale);
    clock.paused = before.paused;
    hooks.setLines(null);
    hooks.sharpen([], []);
    hooks.setSky(1);
    line = now = null;
    ended.end?.();
  }

  const player = {
    get active() {
      return state !== 'off';
    },
    get state() {
      return state;
    },
    get time() {
      return time;
    },
    /** The timetable of the tour playing. */
    get line() {
      return line;
    },
    /** What is shown now is drawn with orbits, paths and names. */
    get lines() {
      return now?.shot.lines ?? false;
    },

    async play(next, { from = 0 } = {}) {
      if (state !== 'off') return;
      const mine = ++run;
      const closed = () => mine !== run;
      tour = next;
      before = { paused: clock.paused, scale: scale.target };
      screen.show(next.name);
      setState('loading');
      sound.unlock();
      try {
        await Promise.all([next.prepare?.(), sound.load(next.sound)]);
        if (closed()) return;
        line = createTimeline(next.shots());
        screen.setShots(line);
        faceAhead();
        clock.paused = true; // the tour sets it
        controller.direct(poseNow);
        await warmUp(from, closed);
      } catch (err) {
        console.warn('The tour could not be loaded', err);
        if (closed()) return;
        stop();
        screen.fail();
        return;
      }
      if (closed()) return;
      time = from;
      now = null; // enters its first shot again
      setState('playing');
      show();
    },

    stop,

    pause() {
      if (state !== 'playing') return;
      turn = turnNow(); // from where the view had got to in turning back
      turning = 0;
      setState('paused');
    },
    resume() {
      if (state !== 'paused') return;
      turning = turn.yaw || turn.pitch || turn.zoom !== 1 ? BACK_SECONDS : 0;
      setState('playing');
    },
    toggle() {
      if (state === 'playing') player.pause();
      else player.resume();
    },
    seek(to) {
      if (!running()) return;
      time = Math.min(line.total, Math.max(0, to));
      faceAhead();
      show();
    },
    /** To the next shot (1) or the one before (-1); past the last one the tour ends. */
    step(dir) {
      if (!running()) return;
      const to = line.step(time, dir);
      if (to === null) player.stop();
      else player.seek(to);
    },

    /** The viewer drags the view (px): the tour waits meanwhile. */
    look(dx, dy) {
      if (!running()) return;
      player.pause();
      turn.yaw -= dx * RAD_PER_PX;
      turn.pitch = Math.min(1.5, Math.max(-1.5, turn.pitch - dy * RAD_PER_PX));
    },
    zoom(factor) {
      if (!running()) return;
      player.pause();
      turn.zoom = Math.min(20, Math.max(0.1, turn.zoom * factor));
    },

    /** Each frame, once the world's things are in their places round `originKm`. */
    place(originKm) {
      if (now) tour.place?.(originKm, now);
    },

    /** Each frame, before the world is worked out. */
    update(dt) {
      if (!running()) return;
      const moving = state === 'playing' && turning === 0;
      if (state === 'playing') {
        if (turning > 0) {
          // The tour waits until the view is its own again.
          turning = Math.max(0, turning - Math.min(dt, MAX_FRAME_DT));
          if (turning === 0) turn = { ...NO_TURN };
        } else {
          time += Math.min(dt, MAX_FRAME_DT);
          if (time >= line.total) {
            stop();
            return;
          }
        }
      }
      show();
      sound.follow(time, moving);
      screen.update({ time, total: line.total, moment: now, figures: now.shot.line?.(now.u, clock.jd) ?? '' });
    },
  };
  return player;
}
