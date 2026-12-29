import { z } from 'zod';
import { agentSessionId } from '@yokai/workbench-contract';
import type { AgentProvider } from '@yokai/workbench-contract';

export const sampleSessionSchema = z.enum(['release', 'settings', 'new']);
export type SampleSessionId = z.infer<typeof sampleSessionSchema>;
export const homeSessionSchema = z.union([sampleSessionSchema, agentSessionId]);
export type HomeSessionId = z.infer<typeof homeSessionSchema>;
export type HomeSearch = { session?: HomeSessionId; project?: string; agent?: AgentProvider };

export const sampleSessions = {
  release: {
    title: 'Draft release notes',
    prompt: 'Draft a short release note for the desktop workbench. Focus on what people can try.',
    heading: 'Desktop workbench preview',
    response: 'Start a thread beside your code, and review what changed before you commit. Here’s a sample tool run.',
  },
  settings: {
    title: 'Plan the settings page',
    prompt: 'What should the settings page show first?',
    heading: 'Settings page',
    response: 'Show what people change most: the agent a thread starts with, its model, and what it may do without asking.',
  },
  new: { title: 'New thread', prompt: '', heading: 'New thread', response: '' },
} as const satisfies Record<SampleSessionId, {
  title: string;
  prompt: string;
  heading: string;
  response: string;
}>;

export const sessionThreads = ['release', 'settings'] as const;

export const sampleFiles = {
  readme: { name: 'README.md', text: '# Yokai\n\nLocal agent workbench' },
  manifest: { name: 'yokai.json', text: '{\n  "id": "example.hello",\n  "sdkVersion": 1\n}' },
} as const;

export const samplePreviewUrl = 'yokai://preview/hello';
