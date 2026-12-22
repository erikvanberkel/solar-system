/** Runs async jobs, at most `atOnce` at a time, in the order given: queue(job) → what the job returns. */
export function createQueue(atOnce = Infinity) {
  const waiting = [];
  let running = 0;

  function next() {
    if (running >= atOnce || !waiting.length) return;
    running++;
    const { job, resolve, reject } = waiting.shift();
    job().then(resolve, reject).finally(() => { running--; next(); });
  }

  return (job) => new Promise((resolve, reject) => {
    waiting.push({ job, resolve, reject });
    next();
  });
}
