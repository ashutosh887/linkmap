const worker = new Worker(new URL('./engine.worker.js', import.meta.url), { type: 'module' });
const pending = new Map();
let nextId = 0;

worker.onmessage = (event) => {
  const { id, result, failed, trap } = event.data;
  const entry = pending.get(id);
  pending.delete(id);
  if (failed) entry.reject(Object.assign(new Error(failed), { trap }));
  else entry.resolve(result);
};

const call = (message) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, ...message });
  });

export const initEngine = () => call({ op: 'init' });
export const findCompany = (candidates) => call({ op: 'find', candidates });
export const openCompany = (number) => call({ op: 'open', number });

export const run = (statement, params) => call({ op: 'run', statement, params });
