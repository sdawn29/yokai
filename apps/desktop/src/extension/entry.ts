import { startHost } from './host';

if (!process.send) throw new Error('Extension host requires a parent process');
// Set to start this process in Node mode. Programs the extension runs must not get it.
delete process.env.ELECTRON_RUN_AS_NODE;
startHost((message) => process.send?.(message), (receive) => process.on('message', receive));
process.on('disconnect', () => process.exit());
