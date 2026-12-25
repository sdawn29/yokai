import type { GitRepository, WorkspaceScope } from '@yokai/workbench-contract';
import { BaseButton, FolderIcon, FolderOpenIcon, Notice } from '@yokai/ui';
import { BranchControl } from './branch-control';
import { GitProblemDialog } from './git-problem-dialog';
import { useGitActions, useRepositories } from './use-git';

const startsHere = 'Agent starts here';

/**
 * The row at the top of the message box when a workspace has several repositories or folders, one chip each.
 * The first is where the agent starts, and the only one a worktree copies.
 */
export function ComposerFolders({ scope, stamp, worktree = false }: { scope: WorkspaceScope; stamp?: string; worktree?: boolean }) {
  const repositories = useRepositories(scope, stamp).data;
  const actions = useGitActions(scope);
  if (!repositories || repositories.length < 2) return null;

  return <div role="group" aria-label="Folders" className="rule-b flex min-w-0 items-center gap-1 overflow-x-auto p-2 [scrollbar-width:none]">
    {repositories.map((entry, index) => {
      const icon = index === 0 ? <FolderOpenIcon size={16} className="shrink-0" /> : <FolderIcon size={16} className="shrink-0" />;
      const hint = index === 0 ? startsHere : undefined;
      const name = <><span className="min-w-0 truncate font-mono text-ink">{entry.name}</span>{hint && <span className="sr-only">{hint}</span>}</>;
      if (worktree) {
        return <span key={entry.folder} className="ui-chip max-w-80 shrink-0" title={hint ? `${entry.name}. ${hint}` : entry.name}>
          {icon}{name}<span className={index === 0 ? 'text-info' : 'text-caution'}>{index === 0 ? 'Copied' : 'In place'}</span>
        </span>;
      }
      if (!entry.repository) {
        return <BaseButton key={entry.folder} type="button" disabled={Boolean(actions.running)} title={hint ? `${entry.name}. ${hint}` : entry.name}
          aria-label={[entry.name, 'Initialize Git', ...(hint ? [hint] : [])].join(', ')}
          className="ui-chip ui-press max-w-80 shrink-0 enabled:hover:bg-raised disabled:opacity-60" onClick={() => void actions.run(entry.folder, { type: 'init' })}>
          {icon}<span className="min-w-0 truncate font-mono text-ink">{entry.name}</span><span className="ui-chip-words text-info">Initialize Git</span>
        </BaseButton>;
      }
      return <BranchControl key={entry.folder} scope={scope} repositories={[entry]} actions={actions} variant="chip" side="top"
        folder={{ name: entry.name, icon, changes: entry.changes, hint }} />;
    })}
    <GitProblemDialog title={actions.problem?.action === 'init' ? 'Git not initialized' : 'Branch not changed'}
      problem={actions.problem} onClose={() => actions.setProblem(undefined)} />
  </div>;
}

/** Says which folders a new worktree does not protect. */
export function WorktreeReach({ repositories }: { repositories: readonly GitRepository[] }) {
  const [copied, ...others] = repositories;
  if (!copied || !others.length) return null;
  const rest = others.length > 2 ? `${others.length} other folders are` : `${others.map(({ name }) => name).join(' and ')} ${others.length === 1 ? 'is' : 'are'}`;
  return <Notice form="line" tone="caution" role="status" className="rule-b px-3 py-2">Only {copied.name} is copied. {rest} edited in place.</Notice>;
}
