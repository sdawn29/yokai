import { z } from 'zod';
import { agentSessionId } from '@yokai/workbench-contract';
import type { AgentProvider } from '@yokai/workbench-contract';

export const sampleSessionSchema = z.enum(['release', 'extensions', 'new']);
export type SampleSessionId = z.infer<typeof sampleSessionSchema>;
export const homeSessionSchema = z.union([sampleSessionSchema, agentSessionId]);
export type HomeSessionId = z.infer<typeof homeSessionSchema>;
export type HomeSearch = { session?: HomeSessionId; project?: string; agent?: AgentProvider };

export const sampleSessions = {
  release: {
    title: 'Draft release notes',
    prompt: 'Draft a short release note for the desktop workbench. Focus on what people can try.',
    heading: 'Desktop workbench preview',
    response: 'Hello Yokai adds a view, the Say hello command, and the Echo tool. Here’s a sample Echo run.',
  },
  extensions: {
    title: 'Plan extension settings',
    prompt: 'What should the extension settings page show first?',
    heading: 'Extension settings',
    response: 'Show installed extensions and their status. Group the commands, views, and tools under the extension that provides them.',
  },
  new: { title: 'New thread', prompt: '', heading: 'New thread', response: '' },
} as const satisfies Record<SampleSessionId, {
  title: string;
  prompt: string;
  heading: string;
  response: string;
}>;

export const sessionThreads = ['release', 'extensions'] as const;

export const sampleFiles = {
  readme: { name: 'README.md', text: '# Yokai\n\nLocal agent workbench' },
  manifest: { name: 'yokai.json', text: '{\n  "id": "example.hello",\n  "sdkVersion": 1\n}' },
} as const;

export const samplePreviewUrl = 'yokai://preview/hello';
