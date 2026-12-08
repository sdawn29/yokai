import { z } from 'zod';
import { contributionId, json, manifestSchema, message } from './validation';
import { problemSchema } from '@yokai/workbench-contract';

export const RPC_VERSION = 1;
const rpc = { v: z.literal(RPC_VERSION), id: z.number().int().positive() };
const invoke = { ...rpc, contribution: contributionId };

export const hostRequest = z.discriminatedUnion('op', [
  z.strictObject({ ...rpc, op: z.literal('activate'), entry: z.string().min(1).max(4096), manifest: manifestSchema }),
  z.strictObject({ ...invoke, op: z.literal('command') }),
  z.strictObject({ ...invoke, op: z.literal('view') }),
  z.strictObject({ ...invoke, op: z.literal('tool'), input: json }),
  z.strictObject({ ...rpc, op: z.literal('cancel') }),
  z.strictObject({ ...rpc, op: z.literal('deactivate') }),
]);

export const hostMessage = z.discriminatedUnion('kind', [
  z.strictObject({ v: z.literal(RPC_VERSION), kind: z.literal('log'), message }),
  z.strictObject({ ...rpc, kind: z.literal('result'), value: json }),
  z.strictObject({ ...rpc, kind: z.literal('error'), error: problemSchema }),
]);

export type HostRequest = z.infer<typeof hostRequest>;
type WithoutEnvelope<T> = T extends HostRequest ? Omit<T, 'v' | 'id'> : never;
export type HostCall = Exclude<WithoutEnvelope<HostRequest>, { op: 'cancel' }>;
export type HostMessage = z.infer<typeof hostMessage>;
