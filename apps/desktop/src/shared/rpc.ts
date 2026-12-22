import { z } from 'zod';
import { contributionId, json, manifestSchema, message } from './validation';
import { problemSchema, viewActionInput } from '@yokai/workbench-contract';

export const RPC_VERSION = 1;
export const credentialFormat = z.enum(['json', 'text']);
export type CredentialFormat = z.infer<typeof credentialFormat>;
const rpc = { v: z.literal(RPC_VERSION), id: z.number().int().positive() };
const invoke = { ...rpc, contribution: contributionId };
const folder = z.string().max(4096).optional();

const credentialResult = z.union([
  z.strictObject({ ok: z.literal(true), value: json }),
  z.strictObject({ ok: z.literal(false), error: problemSchema }),
]);

export const hostRequest = z.discriminatedUnion('op', [
  z.strictObject({ ...rpc, op: z.literal('activate'), entry: z.string().min(1).max(4096), manifest: manifestSchema }),
  z.strictObject({ ...invoke, op: z.literal('command') }),
  z.strictObject({ ...invoke, op: z.literal('view'), folder }),
  z.strictObject({ ...invoke, op: z.literal('action'), folder, input: viewActionInput }),
  z.strictObject({ ...invoke, op: z.literal('tool'), input: json }),
  z.strictObject({ ...rpc, op: z.literal('cancel') }),
  z.strictObject({ ...rpc, op: z.literal('credential-result'), result: credentialResult }),
  z.strictObject({ ...rpc, op: z.literal('deactivate') }),
]);

export const hostMessage = z.discriminatedUnion('kind', [
  z.strictObject({ v: z.literal(RPC_VERSION), kind: z.literal('log'), message }),
  z.strictObject({ v: z.literal(RPC_VERSION), kind: z.literal('refresh'), view: contributionId }),
  z.strictObject({ ...rpc, kind: z.literal('credential-get'), format: credentialFormat }),
  z.strictObject({ ...rpc, kind: z.literal('result'), value: json }),
  z.strictObject({ ...rpc, kind: z.literal('error'), error: problemSchema }),
]);

export type HostRequest = z.infer<typeof hostRequest>;
type WithoutEnvelope<T> = T extends HostRequest ? Omit<T, 'v' | 'id'> : never;
export type HostCall = Exclude<WithoutEnvelope<HostRequest>, { op: 'cancel' | 'credential-result' }>;
export type HostMessage = z.infer<typeof hostMessage>;
