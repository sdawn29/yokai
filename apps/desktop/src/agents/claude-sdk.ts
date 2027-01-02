import { userInfo } from 'node:os';
import type { Options } from '@anthropic-ai/claude-agent-sdk' with { 'resolution-mode': 'import' };
import { agentEnvironment } from './executable';

type Sdk = typeof import('@anthropic-ai/claude-agent-sdk', { with: { 'resolution-mode': 'import' } });
export type ClaudeSdk = Pick<Sdk, 'query' | 'forkSession' | 'getSessionMessages' | 'resolveSettings'>;
export type LoadClaudeSdk = () => Promise<ClaudeSdk>;

export const loadClaudeSdk: LoadClaudeSdk = () => import('@anthropic-ai/claude-agent-sdk');

/** How every Claude process is started: the person's installed `claude`, sign-in and settings. */
export async function claudeOptions({ executable, workspace, additionalDirectories }: {
  executable: string; workspace: string; additionalDirectories: string[];
}): Promise<Options> {
  return {
    pathToClaudeCodeExecutable: executable,
    cwd: workspace,
    additionalDirectories,
    // Claude Code uses the OS account name to find its saved macOS Keychain login.
    env: { ...await agentEnvironment(), USER: userInfo().username },
    systemPrompt: { type: 'preset', preset: 'claude_code' },
    settingSources: ['user', 'project', 'local'],
    includePartialMessages: true,
  };
}
