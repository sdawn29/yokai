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
const pairingCode = z.strictObject({ url: z.string().max(400), expiresAt: z.number(), rows: z.array(z.string().max(200)).max(200) });

export type RemoteDevice = z.infer<typeof remoteDevice>;
export type RemoteAccessStatus = z.infer<typeof remoteAccess>;
export type PairingCode = z.infer<typeof pairingCode>;

export const remoteSchemas = {
  getRemoteAccess: { args: z.undefined(), result: remoteAccess },
  setRemoteAccess: { args: z.strictObject({ enabled: z.boolean() }), result: remoteAccess },
  startPairing: { args: z.undefined(), result: pairingCode },
  cancelPairing: { args: z.undefined(), result: z.null() },
  removeDevice: { args: z.strictObject({ id: z.uuid() }), result: remoteAccess },
};
