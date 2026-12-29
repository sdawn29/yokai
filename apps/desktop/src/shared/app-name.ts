/** Which Yokai this is. Yokai Nightly is installed beside Yokai, so nothing one app names or cleans up may be the other's. */
import { readFileSync } from 'node:fs';
import path from 'node:path';

const { version } = JSON.parse(readFileSync(path.join(__dirname, '../../../../package.json'), 'utf8')) as { version: string };

/** Only `pnpm package --nightly` makes such a version. */
export const nightly = version.includes('-nightly.');
export const appName = nightly ? 'Yokai Nightly' : 'Yokai';
/** In the names of its command, files and folders. */
export const appId = nightly ? 'yokai-nightly' : 'yokai';
