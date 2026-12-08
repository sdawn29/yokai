import { startHost } from './host';

const port = process.versions.electron ? process.parentPort : undefined;
if (port) {
  startHost((message) => port.postMessage(message), (receive) => port.on('message', (event) => receive(event.data)));
} else if (process.send) {
  // Keep the same host entry point runnable by Node for process integration tests.
  startHost((message) => process.send?.(message), (receive) => process.on('message', receive));
  process.on('disconnect', () => process.exit());
} else {
  throw new Error('Extension host requires a parent process');
}
