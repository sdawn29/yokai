import { z } from 'zod';
import { BlocksIcon, CommandIcon, FileTextIcon, FolderIcon, HandIcon, PanelLeftOpenIcon, QuestionIcon, ShieldWarningIcon,
  SlidersIcon, TerminalIcon, TitleIcon, WrenchIcon } from '@yokai/ui';

export const settingsPanel = z.enum(['general', 'appearance', 'notifications', 'shortcuts', 'providers', 'external', 'local',
  'defaults', 'permissions', 'instructions', 'projects', 'editor', 'privacy', 'about']);
export type SettingsPanel = z.infer<typeof settingsPanel>;
/** The panels with their own entry in the sidebar; a provider's page belongs to Providers. */
export type PageId = Exclude<SettingsPanel, 'external' | 'local'>;

export const pages = {
  general: { title: 'General', icon: SlidersIcon, description: 'How Yokai starts and behaves while you work.' },
  appearance: { title: 'Appearance', icon: PanelLeftOpenIcon, description: 'Layout, text and motion on this device.' },
  notifications: { title: 'Notifications', icon: QuestionIcon, description: 'Know when a thread needs you without watching it.' },
  shortcuts: { title: 'Shortcuts', icon: CommandIcon, description: 'Change the keys that run actions on this device.' },
  providers: { title: 'Providers', icon: TerminalIcon, description: 'Agents and local models that can answer in a thread.' },
  defaults: { title: 'Defaults', icon: TitleIcon, description: 'What a new thread starts with. Each thread can still change it.' },
  permissions: { title: 'Permissions', icon: ShieldWarningIcon, description: 'What agents may do before asking. Agents also apply their own rules.' },
  instructions: { title: 'Instructions', icon: FileTextIcon, description: 'Text Yokai adds for every agent. Project files such as AGENTS.md still apply.' },
  projects: { title: 'Projects', icon: FolderIcon, description: 'Folders Yokai knows about. Open one to override the defaults for it.' },
  editor: { title: 'Editor and terminal', icon: WrenchIcon, description: 'Files and the Terminal tab.' },
  privacy: { title: 'Privacy and data', icon: HandIcon, description: 'Threads and settings are stored on this computer.' },
  about: { title: 'About', icon: BlocksIcon, description: 'Version and troubleshooting.' },
} satisfies Record<PageId, { title: string; icon: typeof CommandIcon; description: string }>;

export const pageSections: { label: string; ids: PageId[] }[] = [
  { label: 'App', ids: ['general', 'appearance', 'notifications', 'shortcuts'] },
  { label: 'Agents', ids: ['providers', 'defaults', 'permissions', 'instructions'] },
  { label: 'Workspace', ids: ['projects', 'editor'] },
  { label: 'System', ids: ['privacy', 'about'] },
];
