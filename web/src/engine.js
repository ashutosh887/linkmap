const worker = new Worker(new URL('./engine.worker.js', import.meta.url), { type: 'module' });
const pending = new Map();
let nextId = 0;
let onProgress = () => {};

worker.onmessage = (event) => {
  const { id, progress, result, failed, trap } = event.data;
  if (progress) {
    onProgress(progress);
    return;
  }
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

export const loadStore = (url, storage, progress, version) => {
  onProgress = progress ?? (() => {});
  return call({ op: 'load', url, storage, version });
};

export const run = (statement, params) => call({ op: 'run', statement, params });
