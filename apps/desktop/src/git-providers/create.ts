/** The new request form. Kept per project and branch while Yokai runs; nothing leaves before Push and create. */
import { YokaiError } from '@yokai/workbench-contract';
import type { Preferences, ViewActionResult, ViewBlock } from '@yokai/workbench-contract';
import type { Reviews } from '../agents/review-run';
import { draftInstructions, readDraft, withoutCommands } from './draft';
import { ProviderProblem, WriteProblem } from './provider';
import type { GitProvider } from './provider';
import { changeText, commits, openProject, pushBranch, remoteBranches } from './repository';
import { clip, named } from './text';

type Values = Record<string, string | boolean>;
type Form = {
  provider: GitProvider;
  branch: string;
  targets: string[];
  target: string;
  title: string;
  description: string;
  draft: boolean;
  unpushed: number;
  /** `empty` is a branch with nothing to request. */
  status: 'preparing' | 'ready' | 'sending' | 'empty';
  problem?: string;
  /** Why the fields hold the newest commit and no draft. */
  note?: string;
  /** An agent is asked for the title and description. */
  written: boolean;
  /** What to check about the list of targets. */
  targetNote?: string;
  /** Stops the draft. */
  controller: AbortController;
  /** The thread it was sent from. */
  thread?: string;
};

const titleLength = 255;
const descriptionBytes = 8_000;

export function creating(agents: Reviews, refresh: () => void, opened: (folder: string, branch: string, number: number, thread?: string) => void, preferences: () => Preferences) {
  const forms = new Map<string, Form>();
  const key = (folder: string, branch: string) => `${folder}\n${branch}`;

  async function prepare(folder: string, form: Form) {
    try {
      const found = await commits(folder, form.branch, form.target, AbortSignal.timeout(150_000));
      form.unpushed = found.unpushed;
      form.title = named(found.newest.title, form.branch, titleLength);
      form.description = withoutCommands(clip(found.newest.body, descriptionBytes));
      if (found.count && form.written) await draft(folder, form);
      form.status = found.count ? 'ready' : 'empty';
    } catch {
      form.status = 'ready';
      form.problem = 'The commits could not be read. Check that git fetch works in this project.';
    }
    // A form that was cancelled meanwhile is gone.
    if (forms.get(key(folder, form.branch)) === form) refresh();
  }

  /** Leaves the newest commit in the fields when no agent answers. */
  async function draft(folder: string, form: Form) {
    const { signal } = form.controller;
    try {
      const change = await changeText(folder, form.branch, form.target, signal);
      const written = readDraft(await agents.write(draftInstructions(form.provider.noun, change.log, change.diff, preferences().requestPrompt), signal));
      if (!written) throw new Error('No title');
      form.title = written.title;
      form.description = written.description;
    } catch (error) {
      form.note = (error as { code?: unknown }).code === 'NOT_FOUND' ? 'No agent is connected, so this is your newest commit.'
        : 'Your agent could not write a draft, so this is your newest commit.';
    }
  }

  async function submit(folder: string, form: Form) {
    const { name } = form.provider;
    try {
      const signal = AbortSignal.timeout(200_000);
      const found = await commits(folder, form.branch, form.target, signal);
      if (!found.count) throw new YokaiError('INVALID_REQUEST', `There is nothing to request: this branch has no commits beyond ${form.target}.`);
      const project = await openProject(folder, signal);
      await pushBranch(folder, form.branch, signal);
      form.unpushed = 0;
      const { branch: source, target, title, description, draft: asDraft } = form;
      const made = await project.provider.create(project, { source, target, title, description, draft: asDraft }, signal);
      forms.delete(key(folder, form.branch));
      opened(folder, form.branch, made, form.thread);
    } catch (error) {
      form.status = 'ready';
      form.problem = error instanceof WriteProblem
        ? error.why === 'unknown' ? `${name} did not answer. The request may have been created, so check before trying again.`
          : `${name} refused the request. Your text is kept.`
        : error instanceof ProviderProblem ? `${name} could not be reached. Your text is kept.`
          : error instanceof YokaiError ? clip(error.message, 1000) : 'The request was not created. Your text is kept.';
    }
    refresh();
  }

  const keep = (form: Form, values: Values) => {
    if (form.status === 'sending') return;
    if (typeof values.target === 'string' && form.targets.includes(values.target)) form.target = values.target;
    if (typeof values.title === 'string') form.title = values.title.slice(0, titleLength);
    if (typeof values.description === 'string') form.description = values.description;
    if (typeof values.draft === 'boolean') form.draft = values.draft;
  };

  return {
    /** The checked out branch's form, kept from before or started now. Nothing without a branch or a target. */
    async open(folder: string, cancelled: AbortSignal): Promise<string | undefined> {
      const signal = AbortSignal.any([cancelled, AbortSignal.timeout(25_000)]);
      const project = await openProject(folder, signal);
      const { branch, provider } = project;
      if (!branch) return undefined;
      if (forms.has(key(folder, branch)) && forms.get(key(folder, branch))!.status !== 'empty') return branch;
      const main = await provider.main(project, signal).catch(() => '');
      const names = (await remoteBranches(folder, signal)).filter((name) => name !== branch);
      // The default branch leads even when it was never fetched.
      const all = main && main !== branch ? [main, ...names.filter((name) => name !== main)] : names;
      const targets = all.slice(0, 64);
      if (!targets.length || cancelled.aborted) return undefined;
      const { requestDraft, requestWrite } = preferences();
      const form: Form = { provider, branch, targets, target: targets[0]!, title: '', description: '', draft: requestDraft, written: requestWrite, unpushed: 0, status: 'preparing', controller: new AbortController(),
        ...(!main ? { targetNote: `${provider.name} did not name the default branch. Check the target.` }
          : all.length > targets.length ? { targetNote: 'Only the most recently changed branches are listed.' } : {}) };
      forms.set(key(folder, branch), form);
      void prepare(folder, form);
      return branch;
    },

    /** Returns `leave` when the person is done with the form's screen. */
    action(folder: string, branch: string, id: string, values: Values, thread?: string): ViewActionResult & { leave?: boolean } {
      const form = forms.get(key(folder, branch));
      if (id === 'cancel') {
        form?.controller.abort();
        forms.delete(key(folder, branch));
        return { leave: true };
      }
      if (form) keep(form, values);
      if (id === 'back') return { leave: true };
      if (id === 'submit' && form?.status === 'ready') {
        if (!form.title.trim()) return { message: 'Write a title first.' };
        form.status = 'sending';
        form.thread = thread;
        form.problem = undefined;
        // Not awaited: a push takes longer than an action may.
        void submit(folder, form);
      }
      return {};
    },

    /** Nothing when the form is gone, as after a restart. */
    blocks(folder: string, branch: string): ViewBlock[] | undefined {
      const form = forms.get(key(folder, branch));
      if (!form) return undefined;
      const head: ViewBlock[] = [{ type: 'heading', title: `New ${form.provider.noun}`, back: { id: 'back' } }];
      if (form.status === 'empty') {
        return [...head, { type: 'empty', title: 'There is nothing to request', description: clip(`This branch has no commits beyond ${form.target}.`, 512) }];
      }
      head.push({ type: 'branches', source: clip(branch, 256), target: form.target });
      if (form.status === 'sending') return [...head, { type: 'loading', text: 'Creating the request' }];
      const drafting = form.status === 'preparing';
      const count = form.unpushed;
      return [...head,
        { type: 'row', gap: 16, blocks: [
          { type: 'column', blocks: [{ type: 'field', id: 'target', label: 'Target branch', kind: 'select', value: form.target,
            options: form.targets.map((name) => ({ value: name, label: named(name, name) })) },
          ...(form.targetNote ? [{ type: 'text' as const, quiet: true, text: form.targetNote }] : [])] },
          { type: 'column', blocks: [{ type: 'field', id: 'draft', label: 'Mark as draft', kind: 'switch', value: form.draft }] },
        ] },
        ...(drafting ? [{ type: 'loading' as const, text: form.written ? 'Your agent is writing the title and description' : 'Reading the commits' }] : [
          { type: 'field' as const, id: 'title', label: 'Title', kind: 'text' as const, value: form.title },
          { type: 'field' as const, id: 'description', label: 'Description', kind: 'textarea' as const, value: form.description },
          ...(form.note ? [{ type: 'text' as const, quiet: true, text: form.note }] : []),
        ]),
        ...(form.problem ? [{ type: 'notice' as const, tone: 'danger' as const, title: 'Not created', text: form.problem }] : []),
        { type: 'footer', ...(count && !drafting && { text: `Pushes ${count} ${count === 1 ? 'commit' : 'commits'} first` }), actions: [{ id: 'cancel', label: 'Cancel' },
          ...(drafting ? [] : [{ id: 'submit', label: 'Push and create', style: 'primary' as const }])] },
      ];
    },
  };
}
