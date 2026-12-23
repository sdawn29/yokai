import path from 'node:path';
import { Worker } from 'node:worker_threads';

// Above the host import: loading it takes long enough for a parent to die unnoticed.
new Worker(path.join(__dirname, 'parent-watch.js'), { workerData: process.ppid }).unref();

import { startHost } from './host';

if (!process.send) throw new Error('Extension host requires a parent process');
// Set to start this process in Node mode. Programs the extension runs must not get it.
delete process.env.ELECTRON_RUN_AS_NODE;
startHost((message) => process.send?.(message), (receive) => process.on('message', receive));
process.on('disconnect', () => process.exit());
