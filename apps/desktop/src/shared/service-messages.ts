/** What Electron main and the service say to each other. Each side validates what arrives. */
import { z } from 'zod';
import { actionSchemas, preferencesSchema, problemSchema } from '@yokai/workbench-contract';
import type { Actions, Confirmation, ConfirmationIcon, ConfirmationRow, Result } from '@yokai/workbench-contract';
import { agentChanged, terminalOutput, viewChanged, workbenchChanged } from '@yokai/workbench-contract/channels';
import type { DesktopState, Host } from '../service/host';
import { browseRequest, browseResult } from './browse';

const text = z.string();
const nothing = z.undefined();

// A record, so that an icon added to the contract cannot be left out here and have its question answered no.
const icons: Record<ConfirmationIcon, true> = {
  account: true, agents: true, git: true, hook: true, program: true, rule: true, sandbox: true, server: true, settings: true, token: true, write: true,
};

type ConfirmationGroup = NonNullable<Confirmation['groups']>[number];

// Keyed to the contract's types for the same reason: a new field, optional or not, has to be listed.
const row = z.strictObject({
  icon: z.enum(Object.keys(icons) as ConfirmationIcon[]),
  title: text,
  note: text,
  file: text.optional(),
  runs: z.array(text).optional(),
  open: z.boolean().optional(),
  isNew: z.boolean().optional(),
} satisfies Record<keyof ConfirmationRow, z.ZodType>);

const group = z.strictObject({ label: text, rows: z.array(row) } satisfies Record<keyof ConfirmationGroup, z.ZodType>);

const confirmation: z.ZodType<Confirmation> = z.strictObject({
  title: text,
  details: z.array(text),
  reason: text.optional(),
  groups: z.array(group).optional(),
  notice: text.optional(),
  body: text.optional(),
  confirm: text,
  cancel: text.optional(),
  danger: z.boolean().optional(),
} satisfies Record<keyof Confirmation, z.ZodType>);

type HostSchemas = {
  [K in keyof Host]: { args: z.ZodType<Parameters<Host[K]>>; result: z.ZodType<Awaited<ReturnType<Host[K]>>> };
};

/** What each host method takes and gives back. */
export const hostSchemas: HostSchemas = {
  confirm: { args: z.tuple([confirmation]), result: z.boolean() },
  chooseFolders: {
    args: z.tuple([z.strictObject({ title: text, buttonLabel: text.optional(), multiple: z.boolean().optional(), create: z.boolean().optional() })]),
    result: z.array(text).optional(),
  },
  chooseFile: {
    args: z.tuple([z.strictObject({ title: text, buttonLabel: text, defaultPath: text.optional() })]),
    result: text.optional(),
  },
  copyText: { args: z.tuple([text]), result: nothing },
  openLink: { args: z.tuple([text]), result: nothing },
  openFolder: { args: z.tuple([text]), result: z.boolean() },
  showInFolder: { args: z.tuple([text]), result: nothing },
  trash: { args: z.tuple([text]), result: nothing },
  notify: {
    args: z.tuple([z.strictObject({ title: text, body: text, silent: z.boolean(), onlyUnfocused: z.boolean() })]),
    result: z.boolean(),
  },
  appIcon: { args: z.tuple([text]), result: text.optional() },
  browse: { args: z.tuple([browseRequest]), result: browseResult },
};

const id = z.int().nonnegative();
const result = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), value: z.unknown() }),
  z.strictObject({ ok: z.literal(false), error: problemSchema }),
]);
const state = z.strictObject({
  preferences: preferencesSchema,
  running: z.int().nonnegative(),
  needingAnswer: z.int().nonnegative(),
  remoteAccess: z.boolean(),
});

/** The backend publishes on the workbench's channels; between the processes each has a name. */
export const eventChannels = {
  workbench: workbenchChanged, view: viewChanged, agent: agentChanged, terminal: terminalOutput,
} as const;
export type EventName = keyof typeof eventChannels;

export type ToService =
  /** The arguments are checked where the call is run, with its size limit. */
  | { kind: 'call'; id: number; action: keyof Actions; args: unknown }
  | { kind: 'host-result'; id: number; result: Result<unknown> }
  | { kind: 'attach' } | { kind: 'detach' } | { kind: 'cancel-all' } | { kind: 'shutdown' };

export type FromService =
  | { kind: 'ready'; state: DesktopState }
  | { kind: 'failed'; reason: 'locked' | 'start' }
  | { kind: 'result'; id: number; result: Result<unknown> }
  /** The workbench page validates the payload. */
  | { kind: 'event'; name: EventName; payload: unknown }
  | { kind: 'host'; id: number; method: keyof Host; args: unknown[] }
  | { kind: 'state'; state: DesktopState };

/** The request a message belongs to, readable even when the rest of it is malformed. */
export const envelope = z.object({ kind: text, id });

// Zod types an unknown field as optional, hence the casts.
export const toService = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('call'), id, action: z.enum(Object.keys(actionSchemas) as (keyof Actions)[]), args: z.unknown() }),
  z.strictObject({ kind: z.literal('host-result'), id, result }),
  z.strictObject({ kind: z.enum(['attach', 'detach', 'cancel-all', 'shutdown']) }),
]) as z.ZodType<ToService>;

export const fromService = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('ready'), state }),
  z.strictObject({ kind: z.literal('failed'), reason: z.enum(['locked', 'start']) }),
  z.strictObject({ kind: z.literal('result'), id, result }),
  z.strictObject({ kind: z.literal('event'), name: z.enum(Object.keys(eventChannels) as EventName[]), payload: z.unknown() }),
  z.strictObject({ kind: z.literal('host'), id, method: z.enum(Object.keys(hostSchemas) as (keyof Host)[]), args: z.array(z.unknown()) }),
  z.strictObject({ kind: z.literal('state'), state }),
]) as z.ZodType<FromService>;
