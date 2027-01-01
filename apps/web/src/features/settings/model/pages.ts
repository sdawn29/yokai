import { z } from 'zod';
import { BranchIcon, MessageIcon, CodeIcon, CommandIcon, FileTextIcon, FolderIcon, PlugIcon, SlidersIcon, TerminalIcon, PaletteIcon, LayersIcon, ShieldIcon,
  LockIcon, LaptopIcon } from '@yokai/ui';

export const settingsPanel = z.enum(['general', 'appearance', 'conversation', 'shortcuts', 'providers', 'tools', 'external', 'local',
  'threads', 'permissions', 'instructions', 'projects', 'git', 'editor', 'devices', 'data']);
export type SettingsPanel = z.infer<typeof settingsPanel>;
/** The panels with their own entry in the sidebar; a provider's page belongs to Providers. */
export type PageId = Exclude<SettingsPanel, 'external' | 'local'>;

export const pages: Record<PageId, { title: string; icon: typeof CommandIcon; description?: string }> = {
  general: { title: 'General', icon: SlidersIcon },
  appearance: { title: 'Appearance', icon: PaletteIcon, description: 'Saved on this device.' },
  conversation: { title: 'Conversation', icon: MessageIcon, description: 'How messages, replies and agent work look.' },
  shortcuts: { title: 'Shortcuts', icon: CommandIcon, description: 'Select a key to change it. Escape cancels and Delete removes it.' },
  tools: { title: 'Tools', icon: CodeIcon, description: 'MCP servers that agents can call.' },
  providers: { title: 'Providers', icon: PlugIcon, description: 'Agents that can answer in a thread.' },
  threads: { title: 'New threads', icon: LayersIcon, description: 'What a thread starts with. Each thread can still change it.' },
  permissions: { title: 'Permissions', icon: ShieldIcon, description: 'What agents may do before asking. Agents also apply their own rules.' },
  instructions: { title: 'Instructions', icon: FileTextIcon, description: 'Added for every agent. Project files such as AGENTS.md still apply.' },
  projects: { title: 'Projects', icon: FolderIcon, description: 'Open a project to override the defaults for it.' },
  git: { title: 'Git', icon: BranchIcon, description: 'What the buttons in Changes and Pull requests do. Your own Git configuration still applies.' },
  editor: { title: 'Editor and terminal', icon: TerminalIcon },
  devices: { title: 'Devices', icon: LaptopIcon, description: 'Use this Mac from a phone or browser, or pair it with other Macs.' },
  data: { title: 'Data and support', icon: LockIcon, description: 'Threads and settings are stored on this computer.' },
};

export const pageSections: { label: string; ids: PageId[] }[] = [
  { label: 'App', ids: ['general', 'appearance', 'conversation', 'shortcuts'] },
  { label: 'Agents', ids: ['providers', 'tools', 'threads', 'permissions', 'instructions'] },
  { label: 'Workspace', ids: ['projects', 'git', 'editor'] },
  { label: 'System', ids: ['devices', 'data'] },
];
