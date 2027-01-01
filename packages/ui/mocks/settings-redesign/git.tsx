import { BranchIcon, Button, CopyButton, Input, Notice, PullRequestIcon, StatusLabel, Textarea, UserIcon } from '../../src';
import { defaults } from './content';
import type { Make } from './more';
import type { Group, Row } from './parts';

/** What Git refuses in a branch name, as far as a prefix can break it. */
const badPrefix = (prefix: string) => /[\s~^:?*[\]\\]|\.\.|\/\/|^[/.-]|@\{/.test(prefix);

/** Every Git choice on one page, in the order the work happens. Commit messages move here from Instructions. */
export function git({ values, set, state, say, row, toggle, choice, segments }: Make, commitMessages: Group): Group[] {
  const bad = badPrefix(values.branchPrefix);
  const missing = state === 'first';
  const host = (id: string, name: string, account: string | undefined, command: string): Row => ({ id, label: name, icon: <PullRequestIcon size={16} />, words: `${command} account sign in`,
    text: account ?? <span className="font-mono">{command}</span>,
    control: account ? <StatusLabel indicator="on">Signed in</StatusLabel>
      : <><CopyButton label={`Copy the command for ${name}`} onCopy={() => navigator.clipboard.writeText(command)} /><Button variant="secondary" onClick={() => say(`Asks ${name}'s tool again`)}>Check again</Button></> });

  return [
    { label: 'On this Mac', rows: missing ? [
      { id: 'gitVersion', label: 'Git', icon: <BranchIcon size={16} />, text: <span className="font-mono">xcode-select --install</span>, below: <Notice form="line" tone="caution">Git is not installed.</Notice>,
        control: <><CopyButton label="Copy the command for Git" onCopy={() => navigator.clipboard.writeText('xcode-select --install')} /><Button variant="secondary" onClick={() => say('Looks for Git again')}>Check again</Button></> },
    ] : [
      { id: 'gitVersion', label: 'Git 2.50.1', icon: <BranchIcon size={16} />, text: <span className="font-mono">/usr/bin/git</span> },
      { id: 'gitAuthor', label: 'Commits as', icon: <UserIcon size={16} />, text: 'Mika Tanaka, mika@example.com. From your Git configuration.', words: 'author name email identity' },
    ] },
    { label: 'Branches', rows: [
      { ...row('branchPrefix', 'Branch prefix', undefined, <Input aria-label="Branch prefix" spellCheck={false} maxLength={40} className="ui-input h-8 w-40 px-3 font-mono text-xs"
        value={values.branchPrefix} data-invalid={bad || undefined} aria-invalid={bad} onValueChange={(branchPrefix) => set({ branchPrefix })} />),
      text: bad ? undefined : <>For new worktrees: <span className="font-mono">{values.branchPrefix}add-discount-codes</span></>,
      below: bad && <Notice form="line">Git does not allow this in a branch name.</Notice> },
      choice('switching', 'Switching with uncommitted changes', undefined, [['ask', 'Ask each time'], ['bring', 'Bring changes'], ['stash', 'Stash and switch']]),
      choice('diverged', 'Pulling a diverged branch', undefined, [['ask', 'Ask each time'], ['rebase', 'Rebase'], ['merge', 'Merge']]),
      choice('fetchEvery', 'Fetch in the background', 'Only in trusted folders with an open thread.', [['never', 'Never'], ['5', 'Every 5 minutes'], ['15', 'Every 15 minutes'], ['60', 'Every hour']]),
    ] },
    { label: 'Commits', rows: [
      segments('changesOpen', 'Changes opens on', undefined, [['uncommitted', 'Uncommitted'], ['turn', 'Last turn']]),
      toggle('newFiles', 'Include new files', 'Files Git does not track yet start ticked.'),
      toggle('pushAfter', 'Push after committing'),
    ] },
    { ...commitMessages, words: 'commit prompt git instructions' },
    { label: 'Worktrees', note: 'What the merge form starts with.', rows: [
      segments('worktreeMerge', 'Commits', undefined, [['keep', 'Keep commits'], ['squash', 'Squash']]),
      toggle('removeWorktree', 'Remove worktree after merging', 'The thread stays. Files Git ignores there, such as .env, are deleted.'),
    ] },
    { label: 'Pull requests', note: 'What the create and merge forms start with. GitLab calls them merge requests.', rows: [
      toggle('requestDraft', 'Mark as draft'),
      toggle('requestText', 'Agent writes the title and description', 'Sends the change to the agent. Off uses your newest commit.'),
      choice('requestMethod', 'Merge method', 'When the project allows it.', [['first', 'Project default'], ['squash', 'Squash'], ['merge', 'Merge commit'], ['rebase', 'Rebase']]),
      toggle('deleteBranch', 'Delete branch after merging', 'On the host. Your local branch stays.'),
    ] },
    ...(values.requestText ? [{ label: 'Pull request text', note: 'What the agent is asked. Sent with the commits and the diff.', words: 'prompt title description', field: true,
      action: values.requestPrompt === defaults.requestPrompt ? undefined : <Button variant="secondary" onClick={() => set({ requestPrompt: defaults.requestPrompt })}>Use the default</Button>,
      body: <Textarea className="block w-full rounded-none! px-4!" aria-label="Pull request prompt" rows={3} value={values.requestPrompt} onValueChange={(requestPrompt) => set({ requestPrompt })} /> }] : []),
    { label: 'Accounts', note: 'Yokai uses the account you signed in to each tool with, and stores no token.', rows: [
      host('github', 'GitHub', missing ? undefined : 'mika-tanaka on github.com', missing ? 'brew install gh' : 'gh auth login'),
      host('gitlabHost', 'GitLab', undefined, missing ? 'brew install glab' : 'glab auth login'),
    ] },
  ];
}
