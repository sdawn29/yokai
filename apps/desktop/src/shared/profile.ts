/** Where the background service and the `yokai` command find the profile: the folder the desktop app uses. */
import { homedir } from 'node:os';
import path from 'node:path';
import { appName } from './app-name';

export const profileFolder = () => process.env.YOKAI_PROFILE || path.join(homedir(), 'Library', 'Application Support', appName);
/** In a folder only the owner can open: whoever reaches it can approve a device. */
export const controlSocket = (profile: string) => path.join(profile, 'control', 'sock');
