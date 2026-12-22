/** The Review tab: a run by the person's agent, its findings, and what goes to the thread. Kept while Yokai runs. */
import type { ExtensionContext, ReviewAgent, ReviewFinding, ViewBlock, ViewRow, ViewState } from '@yokai/sdk';
import { fetchHead, get, GitLabProblem, openProject } from './gitlab';
import { clip, named, record, records, string } from './text';

type Finding = ReviewFinding & { diff?: string };
export type Run = { agent: ReviewAgent } & (
  | { status: 'running'; controller: AbortController }
  | { status: 'stopped' }
  | { status: 'failed'; message: string }
  | { status: 'done'; sha: string; title: string; findings: Finding[]; readCheckout: boolean; left: number; ticked: number[]; editing?: number }
);

/** A few lines around the one a finding names, as a diff of their own. */
export function snippet(diff: string, line: number) {
  let at = 0;
  let before = 0;
  let lines: { text: string; old: number; now: number }[] = [];
  const cut = () => {
    const found = lines.findIndex((item) => item.now === line && item.text[0] !== '-');
    if (found < 0) return undefined;
    const shown = lines.slice(Math.max(0, found - 2), found + 3);
    const first = shown[0]!;
    const count = (skip: string) => shown.filter((item) => item.text[0] !== skip).length;
    return clip(`@@ -${first.old},${count('+')} +${first.now},${count('-')} @@\n${shown.map((item) => item.text).join('\n')}\n`, 1000);
  };
  for (const text of diff.split('\n')) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(text);
    if (hunk) {
      const found = cut();
      if (found) return found;
      before = Number(hunk[1]);
      at = Number(hunk[2]);
      lines = [];
    } else if (at && /^[ +-]/.test(text)) {
      lines.push({ text, old: before, now: at });
      if (text[0] !== '+') before++;
      if (text[0] !== '-') at++;
    }
  }
  return cut();
}

export function reviews(agents: ExtensionContext['agents'], refresh: () => void) {
  const runs = new Map<string, Run>();
  const key = (folder: string, iid: number) => `${folder}\n${iid}`;

  async function run(folder: string, iid: number, agent: ReviewAgent, controller: AbortController) {
    const at = key(folder, iid);
    const mine = runs.get(at);
    const signal = controller.signal;
    try {
      const project = await openProject(folder, signal);
      const request = record(await get(project, `merge_requests/${iid}`, signal));
      const files = records(await get(project, `merge_requests/${iid}/diffs?per_page=100`, signal)).slice(0, 100);
      const commit = string(request.sha);
      await fetchHead(folder, iid, commit, signal);
      const title = named(request.title, `!${iid}`, 256);
      // Bounded as it is sent, where a new line takes two bytes.
      let instructions = `Merge request !${iid}: ${title}\n\n${clip(string(request.description), 4000)}`;
      const left: string[] = [];
      for (const file of files) {
        const next = `\n\n--- ${string(file.new_path)}\n${string(file.diff)}`;
        // Only what does not fit is left out, so a smaller file after a large one is still sent.
        if (file.too_large === true || file.collapsed === true || Buffer.byteLength(JSON.stringify(instructions + next)) > 66_000) {
          left.push(`${clip(string(file.new_path), 500)}${file.deleted_file === true ? ' (deleted)' : ''}`);
        } else instructions += next;
      }
      // GitLab sends the first 100 files, and says how many there are.
      const more = Math.max(0, (parseInt(string(request.changes_count), 10) || 0) - 100);
      if (left.length || more) {
        instructions += `\n\nChanges not shown above: ${clip(left.join(', '), 3000)}${more ? `, and ${more} more files` : ''}.`;
      }
      const changed = files.filter((file) => file.deleted_file !== true).map((file) => clip(string(file.new_path), 500));
      const result = await agents.review({ folder, commit, agent: agent.id, instructions, changed }, signal);
      if (runs.get(at) !== mine) return;
      const findings = result.findings.map((finding) => {
        const diff = files.find((file) => file.new_path === finding.file)?.diff;
        const shown = finding.line ? snippet(string(diff), finding.line) : undefined;
        return { ...finding, ...(shown && { diff: shown }) };
      });
      runs.set(at, { status: 'done', agent, sha: commit, title, findings, readCheckout: result.readCheckout, left: left.length + more,
        ticked: findings.map((_, index) => index) });
    } catch (error) {
      if (runs.get(at) !== mine || signal.aborted) return;
      // The person said no to Yokai's question.
      if ((error as { code?: unknown }).code === 'CANCELLED') runs.delete(at);
      else runs.set(at, { status: 'failed', agent, message: error instanceof GitLabProblem ? 'GitLab did not answer. Try again.'
        : clip(error instanceof Error ? error.message : 'The review failed.', 1000) });
    } finally {
      refresh();
    }
  }

  return {
    count(folder: string, iid: number) {
      const now = runs.get(key(folder, iid));
      return now?.status === 'done' ? String(now.findings.length) : undefined;
    },

    async action(folder: string, iid: number, id: string, args: unknown, values: Record<string, string | boolean>,
      selected: Record<string, string[]>) {
      const at = key(folder, iid);
      const now = runs.get(at);
      if (now?.status === 'done' && selected.findings) now.ticked = selected.findings.map((row) => Number(row.slice(1)));
      if ((id === 'review' || id === 'again') && now?.status !== 'running') {
        const agent = id === 'again' && now ? now.agent : (await agents.list()).find((item) => item.id === values.agent);
        if (!agent) return { message: 'That agent is not connected.' };
        const controller = new AbortController();
        runs.set(at, { status: 'running', agent, controller });
        // Not awaited: it takes minutes, and an action has seconds.
        void run(folder, iid, agent, controller);
      }
      if (id === 'stop' && now?.status === 'running') {
        runs.set(at, { status: 'stopped', agent: now.agent });
        now.controller.abort();
      }
      if (now?.status !== 'done') return {};
      if (id === 'edit' && typeof args === 'number') now.editing = args;
      if (id === 'done' && now.editing !== undefined && typeof values.comment === 'string' && values.comment.trim()) {
        now.findings[now.editing] = { ...now.findings[now.editing]!, comment: clip(values.comment, 2000) };
        now.editing = undefined;
      }
      if (id === 'send') {
        const chosen = now.findings.filter((_, index) => now.ticked.includes(index));
        if (!chosen.length) return { message: 'Choose at least one finding.' };
        // Whole findings only, and room left in the message box, which takes 8,192 characters.
        let draft = `Please look at these review findings on !${iid} (${now.title}).`;
        let fitted = 0;
        for (const item of chosen) {
          const next = `${draft}\n\n${fitted + 1}. [${item.level}] ${item.file}${item.line ? `:${item.line}` : ''}: ${item.title}\n${item.comment}`;
          if (next.length > 7_000) break;
          draft = next;
          fitted++;
        }
        const over = chosen.length - fitted;
        return { draft, ...(over && { message: `${over} chosen ${over === 1 ? 'finding' : 'findings'} did not fit in one message.` }) };
      }
      return {};
    },

    async blocks(folder: string, iid: number, sha: string): Promise<ViewBlock[]> {
      return screen(runs.get(key(folder, iid)), sha, await agents.list().catch(() => []));
    },
  };
}

/** A view holds only so much: the lines of code go first, then long comments are cut short on screen. */
function fitted(rows: ViewRow[]) {
  const size = (items: ViewRow[]) => Buffer.byteLength(JSON.stringify(items));
  if (size(rows) <= 70_000) return rows;
  const bare = rows.map((row) => ({ ...row, diff: undefined })).map((row) => JSON.parse(JSON.stringify(row)) as ViewRow);
  if (size(bare) <= 70_000) return bare;
  const each = Math.floor(45_000 / bare.length);
  return bare.map((row) => ({ ...row, text: clip(row.text ?? '', each) }));
}

const levels: Record<ReviewFinding['level'], { text: string; state: ViewState }> = {
  high: { text: 'High', state: 'failed' }, medium: { text: 'Medium', state: 'attention' }, low: { text: 'Low', state: 'off' },
};

function screen(run: Run | undefined, sha: string, agents: ReviewAgent[]): ViewBlock[] {
  if (run?.status === 'running') {
    return [{ type: 'loading', text: `Reviewing with ${run.agent.label}` },
      { type: 'actions', actions: [{ id: 'stop', label: 'Stop', style: 'danger' }] },
      { type: 'text', text: 'Nothing from this branch is run.' }];
  }
  const start = (label: string): ViewBlock[] => agents.length ? [
    { type: 'field', id: 'agent', label: 'Reviewing agent', kind: 'select',
      value: agents.find((agent) => agent.id === run?.agent.id)?.id ?? agents[0]!.id,
      options: agents.map((agent) => ({ value: agent.id, label: agent.label })) },
    { type: 'actions', actions: [{ id: 'review', label, style: 'primary' }] },
  ] : [{ type: 'text', text: 'Connect an agent in Settings to review.' }];
  if (!run) {
    return [{ type: 'empty', title: 'Review with your agent', description: 'Finds bugs and risks in these changes. Nothing is posted to GitLab.' },
      ...start('Start review')];
  }
  if (run.status === 'stopped') return [{ type: 'empty', title: 'Review stopped', description: 'No findings were kept.' }, ...start('Review again')];
  if (run.status === 'failed') {
    return [{ type: 'notice', tone: 'danger', title: 'The review failed', text: run.message }, ...start('Try again')];
  }

  const editing = run.editing === undefined ? undefined : run.findings[run.editing];
  if (editing) {
    return [{ type: 'text', text: editing.title, strong: true },
      { type: 'field', id: 'comment', label: 'Comment', kind: 'textarea', value: editing.comment },
      { type: 'actions', actions: [{ id: 'done', label: 'Done', style: 'primary' }] }];
  }
  const stale: ViewBlock[] = sha === run.sha ? [] : [{ type: 'notice', tone: 'caution', title: 'New commits since this review',
    text: 'Line numbers may have moved.', actions: [{ id: 'again', label: 'Review again' }] }];
  const unread: ViewBlock[] = [
    ...(run.readCheckout ? [] : [{ type: 'text' as const, text: `${run.agent.label} saw only the changed files and the diff.` }]),
    ...(run.left ? [{ type: 'text' as const, text: `${run.left} ${run.left === 1 ? 'file was' : 'files were'} left out of this review.` }] : []),
  ];
  if (!run.findings.length) {
    return [...stale, { type: 'empty', title: 'No findings', description: `${run.agent.label} found nothing to raise.` }, ...unread,
      ...start('Review again')];
  }
  const rows = run.findings.map((finding, index): ViewRow => ({
    id: `n${index}`, title: named(finding.title, finding.file, 256), status: levels[finding.level],
    meta: clip(finding.line ? `${finding.file}:${finding.line}` : finding.file, 500), text: finding.comment,
    selected: run.ticked.includes(index), actions: [{ id: 'edit', label: 'Edit comment', icon: 'edit', args: index }],
    ...(finding.diff && { diff: finding.diff }),
  }));
  return [...stale,
    { type: 'text', text: `Reviewed by ${run.agent.label}`,
      ...(!stale.length && { actions: [{ id: 'again', label: 'Review again', icon: 'refresh' as const }] }) },
    ...unread,
    { type: 'list', id: 'findings', label: 'Findings', selectable: true, rows: fitted(rows) },
    { type: 'actions', actions: [{ id: 'send', label: 'Send to thread', style: 'primary' }] },
  ];
}
