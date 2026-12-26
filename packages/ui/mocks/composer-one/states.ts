import type { Config, Fact, Step } from './composer';

const plan: Step[] = [{ text: 'Read the checkout flow', state: 'done' }, { text: 'Add a codes table', state: 'done' }, { text: 'Validate codes at checkout', state: 'now' }, { text: 'Write the tests', state: 'next' }, { text: 'Update the docs', state: 'next' }];
export const planFact: Fact = { tone: 'plan', name: 'Step 3 of 5', text: 'Validate codes at checkout', steps: plan };
const queued: Fact = { tone: 'queued', name: 'Queued', text: 'Then run the linter and fix what it finds', actions: ['Edit'], removable: true };
const long = `Checkout totals are wrong when two codes are used at once.

Steps to see it:
1. Add any two items to the cart
2. Apply SPRING10, then WELCOME5
3. The second code is taken off the full price, not the reduced one

It should apply them in the order they were added. Keep the API as it is, and add a test for three codes.`;

export type State = { name: string; note: string; config: Config };
export const groups: { name: string; states: State[] }[] = [
  { name: 'Write', states: [
    { name: 'New thread', note: 'Defaults stay quiet: Local and Ask are not spelled out.', config: {} },
    { name: 'In a thread', note: 'The header names the project, so the footer says only the branch.', config: { started: true } },
    { name: 'New worktree', note: 'One line, only for the folder a worktree cannot protect. The rest is in the Where panel.', config: { place: 'worktree', draft: 'Add discount codes to checkout' } },
    { name: 'In a worktree', note: 'The worktree goes by its task name.', config: { started: true, place: 'worktree' } },
    { name: 'On another Mac', note: 'A place other than this Mac is named first.', config: { started: true, place: 'mac-mini' } },
    { name: 'No project', note: 'The thread gets an empty folder of its own.', config: { project: '' } },
    { name: 'Long message', note: 'The field grows to eight lines, then scrolls.', config: { draft: long } },
    { name: 'Attachments', note: 'Pictures and files sit with the words they belong to.', config: { started: true, draft: 'Match this layout', files: [{ name: 'checkout.png', size: '218 KB', picture: 'linear-gradient(135deg, #8fb3d9, #bfaee6)' }, { name: 'cart.png', size: '164 KB', picture: 'linear-gradient(135deg, #9abd9e, #d4b483)' }, { name: 'totals.csv', size: '12 KB' }] } },
    { name: 'Dropping files', note: 'The whole box is the target.', config: { drop: true } },
    { name: 'Plan mode', note: 'A mode changes the prompt and leaves one press to turn it off.', config: { mode: 'plan' } },
    { name: 'Q&A mode', note: 'The same, for asking without edits.', config: { mode: 'ask' } },
    { name: 'Full access', note: 'A level that loosens the default gets its word and its color.', config: { started: true, access: 'full' } },
    { name: 'Earlier message', note: 'Up in an empty field brings back what was sent.', config: { started: true, draft: 'Fix tax rounding for euro orders', facts: [{ tone: 'history', text: 'Earlier message 2 of 8' }] } },
    { name: 'Near the limit', note: 'The count appears from 90%.', config: { started: true, draft: long, count: '562 left' } },
  ] },
  { name: 'Working', states: [
    { name: 'Creating worktree', note: 'What is awaited, on the one line.', config: { place: 'worktree', project: 'yokai', sending: true, facts: [{ tone: 'busy', text: 'Creating worktree' }] } },
    { name: 'Replying', note: 'Stop is the only thing to press until something is typed.', config: { started: true, running: 'queue' } },
    { name: 'Queue a message', note: 'The button says what sending does while the agent works.', config: { started: true, running: 'queue', draft: 'Then run the linter' } },
    { name: 'Steer the reply', note: 'The same place, for an agent that can be guided mid-reply.', config: { started: true, running: 'steer', draft: 'Keep the old endpoint too', placeholder: 'Guide this reply' } },
    { name: 'Following a plan', note: 'The current step. Open the line for all of them.', config: { started: true, running: 'queue', facts: [planFact] } },
    { name: 'Everything at once', note: 'Your own queued message leads. The rest is one press away.', config: { started: true, place: 'worktree', access: 'edit', running: 'queue', facts: [planFact, queued, { tone: 'agents', text: '3 subagents working', actions: ['Open'] }] } },
  ] },
  { name: 'Needs you', states: [
    { name: 'Approve a command', note: 'The request takes the box. Your draft waits behind it.', config: { started: true, running: 'queue', draft: 'Then run the linter', request: { kind: 'command', command: 'pnpm --filter api test -- discounts', folder: 'storefront/api' } } },
    { name: 'Approve an edit', note: 'The change itself, not a description of it.', config: { started: true, running: 'queue', request: { kind: 'edit', path: 'api/src/checkout/total.ts', lines: ['-  return items.reduce((sum, item) => sum + item.price, 0);', '+  const full = items.reduce((sum, item) => sum + item.price, 0);', '+  return codes.reduce(applyCode, full);'] } } },
    { name: 'Approve a plan', note: 'Start, or keep planning.', config: { started: true, running: 'queue', request: { kind: 'plan', steps: ['Add a codes table and its migration', 'Apply codes in the order they were added', 'Show each discount as its own line', 'Test one, two and three codes'] } } },
    { name: 'Answer a question', note: 'Number keys pick. Typing something else is the last row.', config: { started: true, running: 'queue', request: { kind: 'question', prompt: 'Can codes be combined?', options: [{ label: 'Yes, in the order added' }, { label: 'Only the best one', detail: 'Compared at checkout' }, { label: 'Never' }] } } },
  ] },
  { name: 'Cannot send yet', states: [
    { name: 'Reconnecting', note: 'You can keep writing.', config: { started: true, blocked: true, facts: [{ tone: 'busy', text: 'Reconnecting to Claude' }] } },
    { name: 'Could not reconnect', note: 'What happened, and the two ways on.', config: { started: true, blocked: true, facts: [{ tone: 'danger', text: 'Could not reconnect. The saved session has expired.', actions: ['Continue from transcript', 'Try again'] }] } },
    { name: 'Signed out', note: 'One step fixes it, so that step is the button.', config: { started: true, blocked: true, facts: [{ tone: 'caution', text: 'Claude is signed out.', actions: ['Sign in'] }] } },
    { name: 'No agent ready', note: 'First run.', config: { blocked: true, noAgent: true, facts: [{ tone: 'info', text: 'Set up an agent to start.', actions: ['Set up'] }] } },
    { name: 'Mac offline', note: 'The draft stays until it is back.', config: { started: true, place: 'mac-mini', blocked: true, draft: 'Rebase onto main', facts: [{ tone: 'caution', text: 'mac-mini is offline. You can send when it is back.' }] } },
    { name: 'Project not there', note: 'Offers the missing step.', config: { place: 'mac-mini', project: 'yokai', blocked: true, facts: [{ tone: 'info', text: 'yokai is not on mac-mini yet.', actions: ['Clone'] }] } },
    { name: 'File refused', note: 'Names the file and why.', config: { started: true, draft: 'Look at this trace', facts: [{ tone: 'danger', text: 'trace.zip was not attached. It is over 5 MB.' }] } },
    { name: 'Not sent', note: 'Your words are still in the field, and Send is ready to try again.', config: { started: true, draft: 'Add discount codes', facts: [{ tone: 'danger', text: 'Not sent. Claude stopped unexpectedly.' }] } },
    { name: 'Long thread', note: 'Said before it happens.', config: { started: true, facts: [{ tone: 'info', text: 'Your next message starts a fresh session with a shorter version of this thread.' }] } },
    { name: 'Moved away', note: 'Nothing can be written here, so there is no field.', config: { started: true, readOnly: true, facts: [{ tone: 'info', text: 'This thread moved to mac-mini. It is read-only here.', actions: ['New thread'] }] } },
  ] },
];
