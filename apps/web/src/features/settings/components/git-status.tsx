import type { UseQueryResult } from '@tanstack/react-query';
import type { GitAccount } from '@yokai/workbench-contract';
import { BranchIcon, Button, CopyButton, Loading, Notice, PullRequestIcon, RetryIcon, StatusLabel, UserIcon } from '@yokai/ui';
import { remote, workbenchClient } from '../../../platform/client';
import { useGitAccounts, useGitSetup } from '../data/app-queries';
import { SettingEmpty, SettingRows, SettingSection } from './rows';
import type { SettingRow } from './rows';

const install = 'xcode-select --install';
const hosts = [
  { id: 'github', name: 'GitHub', signIn: 'gh auth login', install: 'brew install gh' },
  { id: 'gitlab', name: 'GitLab', signIn: 'glab auth login', install: 'brew install glab' },
] as const;

const copy = (text: string) => workbenchClient.agents.copyReplyCode(text);
const Command = ({ children }: { children: string }) => <span className="font-mono">{children}</span>;

function CheckAgain({ of, query }: { of: string; query: Pick<UseQueryResult, 'isFetching' | 'refetch'> }) {
  return <Button variant="secondary" aria-label={`Check ${of} again`} disabled={query.isFetching} onClick={() => { void query.refetch(); }}><RetryIcon size={16} />Check again</Button>;
}

/** Which Git runs on the Mac and who it commits as. */
export function GitOnThisMac() {
  const query = useGitSetup();
  const { data } = query;
  const author = data && [data.name, data.email].filter(Boolean).join(', ');
  const rows: SettingRow[] = !data ? [] : !data.git ? [
    { id: 'git', label: 'Git', icon: <BranchIcon size={16} />, description: <Command>{install}</Command>, below: <Notice form="line" tone="caution">Git is not installed.</Notice>,
      control: <><CopyButton label="Copy the command for Git" onCopy={() => copy(install)} /><CheckAgain of="Git" query={query} /></> },
  ] : [
    { id: 'git', label: `Git ${data.git.version}`, icon: <BranchIcon size={16} />, description: <Command>{data.git.path}</Command> },
    { id: 'author', label: 'Commits as', icon: <UserIcon size={16} />, description: author ? `${author}. From your Git configuration.` : 'No name or email in your Git configuration, so Git may refuse to commit.' },
  ];
  return <SettingSection label={remote ? 'On your Mac' : 'On this Mac'} id="settings-git-setup">
    {data ? <SettingRows rows={rows} /> : query.isError ? <Notice actions={<CheckAgain of="Git" query={query} />}>{query.error.message}</Notice> : <SettingEmpty><Loading>Reading Git</Loading></SettingEmpty>}
  </SettingSection>;
}

/** Who is signed in to each host. Signing in happens in the host's own tool. */
export function GitAccounts() {
  const query = useGitAccounts();
  const row = ({ id, name, signIn, install: get }: typeof hosts[number], { state, account }: GitAccount): SettingRow => {
    const command = state === 'missing' ? get : signIn;
    return { id, label: name, icon: <PullRequestIcon size={16} />,
      description: state === 'signed-in' ? account : state === 'unreachable' ? `${name} could not be reached.` : <Command>{command}</Command>,
      control: state === 'signed-in' ? <StatusLabel indicator="on">Signed in</StatusLabel>
        : <>{state !== 'unreachable' && <CopyButton label={`Copy the command for ${name}`} onCopy={() => copy(command)} />}<CheckAgain of={name} query={query} /></> };
  };
  return <SettingSection label="Accounts" id="settings-git-accounts" note="Yokai uses the account you signed in to each tool with, and stores no token.">
    {query.data ? <SettingRows rows={hosts.map((host) => row(host, query.data[host.id]))} />
      : query.isError ? <Notice actions={<CheckAgain of="accounts" query={query} />}>{query.error.message}</Notice> : <SettingEmpty><Loading>Asking GitHub and GitLab</Loading></SettingEmpty>}
  </SettingSection>;
}
