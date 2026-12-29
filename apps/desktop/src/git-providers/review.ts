/** A review by the person's agent, its findings, and what goes to the thread. Kept while Yokai runs. */
import { YokaiError } from '@yokai/workbench-contract';
import type { ViewActionResult, ViewBlock, ViewFact, ViewNote, ViewState } from '@yokai/workbench-contract';
import type { ReviewAgent, ReviewFinding } from '../agents/review';
import type { Reviews } from '../agents/review-run';
import type { Data } from './data';
import { ProviderProblem } from './provider';
import type { GitProvider } from './provider';
import { fetchHead } from './repository';
import { age, clip, named } from './text';

type Finding = ReviewFinding & { diff?: string };
type By = { agent: string; model?: string; label: string };
type Done = { by: By; at: number; sha: string; title: string; findings: Finding[]; readCheckout: boolean; left: number; ticked: number[]; editing?: number };
/** The last findings stay while another review runs, and when it stops or fails. */
type Run = { done?: Done; running?: { by: By; controller: AbortController }; failed?: string };

/** A few lines around a line of the new file, or of the old one, as a diff of their own. */
export function snippet(diff: string, line: number, { before: above = 2, after: below = 2, old = false } = {}) {
  let at = 0;
  let before = 0;
  let lines: { text: string; old: number; now: number }[] = [];
  const cut = () => {
    const found = lines.findIndex((item) => old ? item.old === line && item.text[0] !== '+' : item.now === line && item.text[0] !== '-');
    if (found < 0) return undefined;
    const shown = lines.slice(Math.max(0, found - above), found + below + 1);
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

const levels: Record<ReviewFinding['level'], { text: string; state: ViewState }> = {
  high: { text: 'High', state: 'failed' }, medium: { text: 'Medium', state: 'attention' }, low: { text: 'Low', state: 'off' },
};

export function reviews(agents: Reviews, data: Data, refresh: () => void) {
  const runs = new Map<string, Run>();
  /** What was chosen last, where the next choice starts. */
  let last: { agent: string; model?: string } | undefined;
  const of = (folder: string, number: number) => {
    const key = `${folder}\n${number}`;
    const found = runs.get(key) ?? {};
    runs.set(key, found);
    return found;
  };

  async function run(folder: string, number: number, now: Run, mine: NonNullable<Run['running']>) {
    const { by, controller: { signal } } = mine;
    let host = 'The host';
    try {
      const { value: project } = await data.open(folder, signal);
      const { provider } = project;
      host = provider.name;
      // Read now, not from what is kept: the agent is given the change as it is.
      const [request, { files }] = await Promise.all([provider.request(project, number, signal), provider.files(project, number, signal)]);
      const { sha: commit, title } = request;
      await fetchHead(folder, provider, number, commit, signal);
      // Bounded as it is sent, where a new line takes two bytes.
      let instructions = `${provider.noun[0]!.toUpperCase()}${provider.noun.slice(1)} ${provider.mark}${number}: ${title}\n\n${clip(request.description, 4000)}`;
      const left: string[] = [];
      for (const file of files) {
        const next = `\n\n--- ${file.path}\n${file.diff}`;
        // Only what does not fit is left out, so a smaller file after a large one is still sent.
        if (file.large || Buffer.byteLength(JSON.stringify(instructions + next)) > 66_000) {
          left.push(`${clip(file.path, 500)}${file.deleted ? ' (deleted)' : ''}`);
        } else instructions += next;
      }
      // The first 100 files are read, and the request says how many there are.
      const more = Math.max(0, (parseInt(request.files ?? '', 10) || 0) - 100);
      if (left.length || more) {
        instructions += `\n\nChanges not shown above: ${clip(left.join(', '), 3000)}${more ? `, and ${more} more files` : ''}.`;
      }
      const changed = files.filter((file) => !file.deleted).map((file) => clip(file.path, 500));
      const result = await agents.review({ folder, commit, agent: by.agent, ...(by.model && { model: by.model }), instructions, changed }, signal);
      if (now.running !== mine) return;
      const findings = result.findings.map((finding) => {
        const diff = files.find((file) => file.path === finding.file)?.diff ?? '';
        const shown = finding.line ? snippet(diff, finding.line) : undefined;
        return { ...finding, ...(shown && { diff: shown }) };
      });
      now.done = { by, at: Date.now(), sha: commit, title, findings, readCheckout: result.readCheckout, left: left.length + more,
        ticked: findings.map((_, index) => index) };
      now.running = undefined;
    } catch (error) {
      if (now.running !== mine || signal.aborted) return;
      now.running = undefined;
      // Cancelled is the person saying no to Yokai's question.
      if ((error as { code?: unknown }).code !== 'CANCELLED') {
        now.failed = error instanceof ProviderProblem ? `${host} did not answer. Try again.` : error instanceof YokaiError ? clip(error.message, 1000) : 'The review could not be finished. Try again.';
      }
    } finally {
      refresh();
    }
  }

  function send({ mark }: GitProvider, number: number, done: Done): ViewActionResult {
    const chosen = done.findings.filter((_, index) => done.ticked.includes(index));
    if (!chosen.length) return { message: 'Choose at least one finding.' };
    // Whole findings only, and room left in the message box, which takes 8,192 characters.
    let draft = `Please look at these review findings on ${mark}${number} (${done.title}).`;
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

  /** The question before a review. Choosing another agent asks again, with its models. */
  async function ask(provider: GitProvider, folder: string, number: number, about: ViewFact[], values: Record<string, string | boolean>): Promise<ViewActionResult> {
    const title = 'Review these changes';
    const offered = await agents.list().catch((): ReviewAgent[] => []);
    if (!offered.length) return { dialog: { title, blocks: [{ type: 'text', text: 'Connect an agent in Settings to review.' }] } };
    const agent = offered.find((item) => item.id === (values.agent ?? last?.agent)) ?? offered[0]!;
    // A choice holds 64, the agent's own default always among them.
    const models = agent.models?.slice(0, 64) ?? [];
    const wanted = values.agent === undefined && last?.agent === agent.id ? last.model : agent.model;
    const model = models.find((item) => item.id === wanted) ?? models.find((item) => item.id === agent.model) ?? models[0];
    const { done } = of(folder, number);
    const count = done?.findings.length;
    return { dialog: { title, blocks: [
      { type: 'text', text: 'Your agent reads these changes and lists bugs and risks under their files. You choose which go to the thread.' },
      ...(about.length ? [{ type: 'facts' as const, items: about }] : []),
      { type: 'row', gap: 12, blocks: [
        { type: 'field', id: 'agent', label: 'Reviewing agent', kind: 'select', value: agent.id, changes: true,
          options: offered.map((item) => ({ value: item.id, label: item.label })) },
        ...(model ? [{ type: 'field' as const, id: 'model', label: 'Model', kind: 'select' as const, value: model.id,
          options: models.map((item) => ({ value: item.id, label: item.label })) }] : []),
      ] },
      { type: 'text', quiet: true, text: count ? `The ${count === 1 ? 'finding you have is' : `${count} findings you have are`} replaced when this review ends.` : `Nothing is posted to ${provider.name}.` },
      { type: 'footer', actions: [{ id: 'keep', label: 'Cancel' }, { id: 'review', label: 'Start review', style: 'primary' }] },
    ] } };
  }

  return {
    running: (folder: string, number: number) => Boolean(of(folder, number).running),
    reviewed: (folder: string, number: number) => Boolean(of(folder, number).done),

    async action(provider: GitProvider, folder: string, number: number, id: string, args: unknown, values: Record<string, string | boolean>,
      selected: Record<string, string[]>, about: ViewFact[]): Promise<ViewActionResult> {
      const now = of(folder, number);
      const { done } = now;
      // The findings are under their files, or in a list of their own when the host did not send the file.
      if (done && (selected.files || selected.elsewhere)) done.ticked = [...selected.files ?? [], ...selected.elsewhere ?? []].map((row) => Number(row.slice(1)));
      if (id === 'ask' || id === 'agent') return now.running ? {} : ask(provider, folder, number, about, values);
      if (id === 'keep') return { close: true };
      if (id === 'review' && !now.running) {
        const agent = (await agents.list()).find((item) => item.id === values.agent);
        if (!agent) return { message: 'That agent is not connected.' };
        const model = agent.models?.find((item) => item.id === values.model);
        last = { agent: agent.id, ...(model && { model: model.id }) };
        now.failed = undefined;
        now.running = { by: { ...last, label: model ? `${agent.label}, ${model.label}` : agent.label }, controller: new AbortController() };
        // Not awaited: it takes minutes, and an action has seconds.
        void run(folder, number, now, now.running);
        return { close: true };
      }
      if (id === 'stop' && now.running) {
        const { controller } = now.running;
        now.running = undefined;
        controller.abort();
      }
      if (!done) return {};
      if (id === 'edit' && typeof args === 'number') done.editing = args;
      if (id === 'done' && done.editing !== undefined && typeof values.comment === 'string' && values.comment.trim()) {
        done.findings[done.editing] = { ...done.findings[done.editing]!, comment: clip(values.comment, 2000) };
        done.editing = undefined;
      }
      return id === 'send' ? send(provider, number, done) : {};
    },

    /** What stands above the files: a run that goes on, how the last one went, and what was found. */
    blocks(folder: string, number: number, sha: string): ViewBlock[] {
      const { running, failed, done } = of(folder, number);
      const blocks: ViewBlock[] = [];
      if (running) {
        blocks.push({ type: 'column', gap: 8, blocks: [
          { type: 'facts', items: [{ text: 'Reviewing', state: 'running' }, { text: running.by.label, icon: 'user' }] },
          { type: 'text', quiet: true, text: 'Nothing from this branch is run. You can go on reading or leave.' },
          { type: 'actions', actions: [{ id: 'stop', label: 'Stop', style: 'danger' }] },
        ] });
      }
      if (failed) blocks.push({ type: 'notice', tone: 'danger', title: 'The review failed', text: failed });
      if (!done) return blocks;
      const counts = (['high', 'medium', 'low'] as const).flatMap((level): ViewFact[] => {
        const count = done.findings.filter((finding) => finding.level === level).length;
        return count ? [{ text: `${count} ${level}`, state: levels[level].state }] : [];
      });
      const unread = [...(done.readCheckout ? [] : [`${done.by.label} saw only the changed files and the diff.`]),
        ...(done.left ? [`${done.left} ${done.left === 1 ? 'file was' : 'files were'} left out of this review.`] : [])];
      if (sha !== done.sha) blocks.push({ type: 'notice', tone: 'caution', title: 'New commits since this review', text: 'Line numbers may have moved.' });
      blocks.push({ type: 'column', gap: 8, blocks: [
        { type: 'facts', items: [...(counts.length ? counts : [{ text: 'No findings', state: 'on' as const }]),
          { text: done.by.label, icon: 'user' }, { text: age(done.at), icon: 'clock' }] },
        ...(unread.length ? [{ type: 'text' as const, quiet: true, text: unread.join(' ') }] : []),
        ...(counts.length ? [{ type: 'actions' as const, actions: [{ id: 'send', label: 'Send to thread' }] }] : []),
      ] });
      return blocks;
    },

    /** The findings, each with its file, in at most `bytes`: their code goes first, then long comments are cut on screen. */
    notes(folder: string, number: number, bytes: number): { file: string; note: ViewNote }[] {
      const { done } = of(folder, number);
      if (!done?.findings.length) return [];
      const notes = done.findings.map((finding, index): { file: string; note: ViewNote } => {
        const editing = done.editing === index;
        return { file: finding.file, note: {
          id: `n${index}`, title: named(finding.title, finding.file, 256), selected: done.ticked.includes(index),
          facts: [levels[finding.level], ...(finding.line ? [{ text: `Line ${finding.line}` }] : [])],
          ...(editing ? { field: { id: 'comment', label: 'Comment', value: finding.comment }, actions: [{ id: 'done', label: 'Done' }] }
            : { text: finding.comment, actions: [{ id: 'edit', label: 'Edit comment', icon: 'edit' as const, args: index }] }),
          ...(finding.diff && { diff: finding.diff }),
        } };
      });
      const size = () => Buffer.byteLength(JSON.stringify(notes));
      if (size() > bytes) for (const { note } of notes) delete note.diff;
      if (size() > bytes) {
        const each = Math.floor(bytes / 2 / notes.length);
        for (const { note } of notes) if (note.text) note.text = clip(note.text, each);
      }
      return notes;
    },
  };
}
export type Reviewing = ReturnType<typeof reviews>;
