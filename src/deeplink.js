// Links into the app: `?scenario=starlink&step=flight` starts that scenario
// and goes to that step of its card (a milestone, or for Starlink a trip).
// `?scenario=voyager1&tour` plays its guided tour.
// The address follows what is running, so it can be copied as a link.

const sameId = (a, b) => (a ?? '').toLowerCase() === (b ?? '').toLowerCase();

/**
 * `scenarios` is the scenario manager; `location` and `history` are the
 * browser's. A step is known by the `id` the scenario's card gives it. Ids
 * in an address are matched whatever their case. `tours` plays the scenarios'
 * guided tours: { active, play(tour) } (see createTourPlayer).
 */
export function createDeepLinks({ scenarios, location, history, tours = null }) {
  let opening = false;
  let shown = null; // what the address was last made to show

  return {
    /** Opens what the address asks for, if anything. */
    async open() {
      const params = new URLSearchParams(location.search);
      const scenario = scenarios.list.find((s) => sameId(s.id, params.get('scenario')));
      if (!scenario) return;
      opening = true;
      try {
        if (scenarios.active !== scenario) await scenarios.toggle(scenario.id);
      } finally {
        opening = false;
      }
      if (scenarios.active !== scenario) return; // it failed to start
      if (params.has('tour') && scenario.tour && tours) {
        tours.play(scenario.tour);
        return;
      }
      const step = scenario.card().steps?.find((s) => s.id !== undefined && sameId(s.id, params.get('step')));
      // A step can be a switch (a Starlink trip): going to the one shown would turn it off.
      if (step && !step.current) step.go();
    },

    /**
     * Makes the address name the running scenario and the step it is on. Meant
     * to be called every frame: it looks at the card only when the scenario
     * says the card has changed (`cardKey`), and rewrites the address only if
     * it names something else.
     */
    sync() {
      if (opening) return; // the link being opened must outlast the loading
      const active = scenarios.active;
      // A tour runs through the steps on its own: the address names the tour.
      const touring = !!active && !!tours?.active;
      const key = touring ? `${active.id}|tour` : active ? `${active.id}|${active.cardKey?.() ?? ''}` : '';
      if (key === shown) return;
      shown = key;
      const scenario = active?.id ?? null;
      const step = touring ? null : active?.card().steps?.find((s) => s.current && s.id !== undefined)?.id ?? null;
      const params = new URLSearchParams(location.search);
      if (sameId(params.get('scenario'), scenario) && sameId(params.get('step'), step) && params.has('tour') === touring) return;
      params.delete('scenario');
      params.delete('step');
      params.delete('tour');
      if (scenario) params.set('scenario', scenario);
      if (step) params.set('step', step);
      if (touring) params.set('tour', '1');
      const query = params.toString();
      history.replaceState(null, '', location.pathname + (query ? `?${query}` : '') + location.hash);
    },
  };
}
