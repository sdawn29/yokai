import { z } from 'zod';

/** A phone or browser that may connect. */
const remoteDevice = z.strictObject({ id: z.uuid(), name: z.string().min(1).max(40), approvedAt: z.number(), lastUsedAt: z.number() });
const remoteAccess = z.strictObject({
  enabled: z.boolean(),
  /** Present while Yokai is listening. */
  address: z.string().max(300).optional(),
  /** Why it is not listening although it is on. */
  error: z.string().max(300).optional(),
  devices: z.array(remoteDevice).max(50),
});
/** A code to show. `rows` are its modules, `1` for a dark one. */
const pairingCode = z.strictObject({ url: z.string().max(400), machineLink: z.string().max(500), expiresAt: z.number(), rows: z.array(z.string().max(200)).max(200) });

/** Another Mac this one is paired with. `changed` means it shows a certificate that is not the pinned one. */
const machine = z.strictObject({
  id: z.uuid(), name: z.string().min(1).max(40), address: z.string().max(300),
  state: z.enum(['connected', 'offline', 'changed', 'removed']),
});
/** The steps of setting a Mac up over SSH, in order. */
export const machineSetupSteps = ['connect', 'copy', 'build', 'start', 'pair'] as const;
const machineSetup = z.strictObject({
  host: z.string().max(200), step: z.enum(machineSetupSteps),
  /** Set once it has stopped, with what the other Mac said. */
  error: z.string().max(400).optional(), detail: z.string().max(4096).optional(),
});
export type MachineSetup = z.infer<typeof machineSetup>;
export type MachineSetupStep = MachineSetup['step'];
/** `host` or `user@host`, or a name from the SSH config. Never something SSH reads as an option. */
const sshHost = z.string().max(200).regex(/^([A-Za-z0-9_][\w.-]*@)?[A-Za-z0-9_][\w.-]*$/);
const machines = z.strictObject({
  setup: machineSetup.optional(),
  machines: z.array(machine).max(20),
  /** A pairing that waits for the other Mac, or why it ended. */
  pairing: z.strictObject({ name: z.string().max(40), address: z.string().max(300), error: z.string().max(300).optional() }).optional(),
});

/** An address Git can clone from. Local paths and helper commands are not among them. */
const repositoryUrl = z.string().max(2048).regex(/^(https?:\/\/|ssh:\/\/)\S+$|^[\w.][\w.-]*@[\w.-]+:(?![-/])\S+$/);
const projectRemote = z.strictObject({ projectId: z.uuid(), name: z.string().max(200), url: z.string().max(2048).optional() });
/** A local project as another Mac has it: there, missing with what to clone, or with no origin to match by. */
const machineProject = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('found') }),
  z.strictObject({ state: z.literal('missing'), url: repositoryUrl, folder: z.string().max(200) }),
  z.strictObject({ state: z.literal('unmatched') }),
]);
export type ProjectRemote = z.infer<typeof projectRemote>;
export type MachineProject = z.infer<typeof machineProject>;

export type Machine = z.infer<typeof machine>;
export type MachinesStatus = z.infer<typeof machines>;
export type RemoteDevice = z.infer<typeof remoteDevice>;
export type RemoteAccessStatus = z.infer<typeof remoteAccess>;
export type PairingCode = z.infer<typeof pairingCode>;

export const remoteSchemas = {
  getRemoteAccess: { args: z.undefined(), result: remoteAccess },
  setRemoteAccess: { args: z.strictObject({ enabled: z.boolean() }), result: remoteAccess },
  startPairing: { args: z.undefined(), result: pairingCode },
  cancelPairing: { args: z.undefined(), result: z.null() },
  removeDevice: { args: z.strictObject({ id: z.uuid() }), result: remoteAccess },
  listMachines: { args: z.undefined(), result: machines },
  pairMachine: { args: z.strictObject({ link: z.string().min(1).max(500), name: z.string().max(40).optional() }), result: machines },
  cancelMachinePairing: { args: z.undefined(), result: machines },
  setUpMachine: { args: z.strictObject({ host: sshHost, name: z.string().max(40).optional() }), result: machines },
  cancelMachineSetup: { args: z.undefined(), result: machines },
  removeMachine: { args: z.strictObject({ id: z.uuid() }), result: machines },
  listProjectRemotes: { args: z.undefined(), result: z.array(projectRemote).max(500) },
  cloneProject: { args: z.strictObject({ url: repositoryUrl }), result: z.uuid() },
  machineProject: { args: z.strictObject({ machineId: z.uuid(), projectId: z.uuid() }), result: machineProject },
  cloneToMachine: { args: z.strictObject({ machineId: z.uuid(), projectId: z.uuid() }), result: machineProject },
};
