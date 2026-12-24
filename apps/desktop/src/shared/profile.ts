/** Where the background service and the `yokai` command find the profile: the folder the desktop app uses. */
import { homedir } from 'node:os';
import path from 'node:path';

export const profileFolder = () => process.env.YOKAI_PROFILE || path.join(homedir(), 'Library', 'Application Support', 'Yokai');
/** In a folder only the owner can open: whoever reaches it can approve a device. */
export const controlSocket = (profile: string) => path.join(profile, 'control', 'sock');
