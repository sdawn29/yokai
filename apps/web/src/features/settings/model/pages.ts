import { z } from 'zod';
import { BellIcon, CommandIcon, FileTextIcon, FolderIcon, InfoIcon, PlugIcon, SlidersIcon, TerminalIcon, PaletteIcon, LayersIcon, ShieldKeyholeIcon,
  LockIcon, LaptopIcon } from '@yokai/ui';

export const settingsPanel = z.enum(['general', 'appearance', 'notifications', 'shortcuts', 'providers', 'external', 'local',
  'defaults', 'permissions', 'instructions', 'projects', 'editor', 'devices', 'privacy', 'about']);
export type SettingsPanel = z.infer<typeof settingsPanel>;
/** The panels with their own entry in the sidebar; a provider's page belongs to Providers. */
export type PageId = Exclude<SettingsPanel, 'external' | 'local'>;

export const pages = {
  general: { title: 'General', icon: SlidersIcon, description: 'How Yokai starts and behaves while you work.' },
  appearance: { title: 'Appearance', icon: PaletteIcon, description: 'Theme, layout, text and motion on this device.' },
  notifications: { title: 'Notifications', icon: BellIcon, description: 'Know when a thread needs you without watching it.' },
  shortcuts: { title: 'Shortcuts', icon: CommandIcon, description: 'Change the keys that run actions on this device.' },
  providers: { title: 'Providers', icon: PlugIcon, description: 'Agents that can answer in a thread.' },
  defaults: { title: 'Defaults', icon: LayersIcon, description: 'What a new thread starts with. Each thread can still change it.' },
  permissions: { title: 'Permissions', icon: ShieldKeyholeIcon, description: 'What agents may do before asking. Agents also apply their own rules.' },
  instructions: { title: 'Instructions', icon: FileTextIcon, description: 'Text Yokai adds for every agent. Project files such as AGENTS.md still apply.' },
  projects: { title: 'Projects', icon: FolderIcon, description: 'Folders Yokai knows about. Open one to override the defaults for it.' },
  editor: { title: 'Editor and terminal', icon: TerminalIcon, description: 'Files and the Terminal tab.' },
  devices: { title: 'Devices', icon: LaptopIcon, description: 'Pair other Macs, or use this Mac from a phone or browser on your local network.' },
  privacy: { title: 'Privacy and data', icon: LockIcon, description: 'Threads and settings are stored on this computer.' },
  about: { title: 'About', icon: InfoIcon, description: 'Version and troubleshooting.' },
} satisfies Record<PageId, { title: string; icon: typeof CommandIcon; description: string }>;

export const pageSections: { label: string; ids: PageId[] }[] = [
  { label: 'App', ids: ['general', 'appearance', 'notifications', 'shortcuts'] },
  { label: 'Agents', ids: ['providers', 'defaults', 'permissions', 'instructions'] },
  { label: 'Workspace', ids: ['projects', 'editor'] },
  { label: 'System', ids: ['devices', 'privacy', 'about'] },
];
