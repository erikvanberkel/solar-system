/**
 * Runs at most one scenario at a time. A scenario is
 * `{ id, start(): Promise, stop(), update(frame) }`; start may load data. One
 * with `steerClock(clock)` may set the clock right after it has ticked, before
 * the world is worked out for the frame.
 */
export function createScenarioManager(scenarios) {
  const byId = new Map(scenarios.map((s) => [s.id, s]));
  const errors = new Map();
  const listeners = [];
  let active = null;
  let starting = false;
  const changed = () => listeners.forEach((fn) => fn());

  return {
    list: scenarios,
    get active() {
      return active;
    },
    errorFor: (id) => errors.get(id) ?? null,
    onChange: (fn) => listeners.push(fn),

    /** Starts the scenario, or stops it if it is the one running. */
    async toggle(id) {
      if (starting) return;
      const next = byId.get(id);
      const wasActive = active;
      if (active) {
        active.stop();
        active = null;
      }
      if (wasActive === next) {
        changed();
        return;
      }
      starting = true;
      errors.delete(id);
      try {
        await next.start();
        active = next;
      } catch (err) {
        errors.set(id, err);
      } finally {
        starting = false;
      }
      changed();
    },

    steerClock(clock) {
      active?.steerClock?.(clock);
    },

    update(frame) {
      active?.update(frame);
    },
  };
}
