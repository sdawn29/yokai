import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { agentProviderNames } from '@yokai/workbench-contract';
import type { AgentSession } from '@yokai/workbench-contract';

export function threadMarkdown({ title, provider, turns }: Pick<AgentSession, 'title' | 'provider' | 'turns'>) {
  return [
    `# ${title}`,
    `Agent: ${agentProviderNames[provider]}`,
    ...turns.flatMap((turn) => [
      '## You',
      [turn.prompt, ...(turn.steers ?? [])].join('\n\n'),
      ...(turn.attachments ? [`Attached: ${turn.attachments.map(({ name }) => name).join(', ')}`] : []),
      `## ${agentProviderNames[turn.provider ?? provider]}`,
      [turn.response, turn.proposedPlan?.text, turn.error && `Error: ${turn.error}`].filter(Boolean).join('\n\n') || `(${turn.status})`,
    ]),
  ].join('\n\n') + '\n';
}

/** A name that is safe on every system, told apart from another thread of the same title. */
export function threadFileName({ id, title }: Pick<AgentSession, 'id' | 'title'>) {
  const safe = title.replace(/[^\p{L}\p{N} _-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  return `${safe || 'Thread'} ${id.slice(0, 8)}.md`;
}

/** Writes one file for each thread into a new folder inside `parent`. Nothing that is there is replaced. */
export async function exportThreads(parent: string, sessions: readonly AgentSession[], now = new Date()) {
  const stamp = now.toISOString().slice(0, 19).replace('T', ' ').replaceAll(':', '.');
  const folder = path.join(parent, `Yokai threads ${stamp}`);
  await mkdir(folder);
  for (const session of sessions) await writeFile(path.join(folder, threadFileName(session)), threadMarkdown(session), { flag: 'wx' });
  return folder;
}
