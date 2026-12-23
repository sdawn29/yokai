import { workerData } from 'node:worker_threads';

// A thread of its own, so it still runs while an extension holds the main one and 'disconnect' cannot arrive.
// An orphan gets a new parent, so a changed id means the one that started this process died.
setInterval(() => {
  if (process.ppid !== workerData) process.kill(process.pid, 'SIGKILL');
}, 1000);
