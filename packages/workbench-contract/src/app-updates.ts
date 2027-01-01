/** Updating Yokai itself. Electron main does it, so the service and paired devices never see these calls. */
import { z } from 'zod';

export const appUpdateLimits = { notes: 20_000, message: 300 } as const;
const version = z.string().max(40);

const appUpdate = z.strictObject({
  /** The version that is running. */
  version,
  /** `unsupported` is a copy without a version of its own, built from source. */
  step: z.enum(['unsupported', 'idle', 'checking', 'downloading', 'preparing', 'ready']),
  /** When GitHub last answered, in milliseconds. */
  checkedAt: z.number().optional(),
  /** Present while a newer version is out. */
  release: z.strictObject({
    version,
    /** Markdown. */
    notes: z.string().max(appUpdateLimits.notes),
    /** Of the download. Absent when there is nothing this Mac can install. */
    bytes: z.int().positive().optional(),
    /** Why it has to be downloaded by hand: where Yokai is, what the account may change, or what was published. */
    manual: z.enum(['place', 'access', 'release']).optional(),
  }).optional(),
  received: z.int().nonnegative().optional(),
  failure: z.strictObject({ during: z.enum(['check', 'update']), message: z.string().max(appUpdateLimits.message) }).optional(),
});
export type AppUpdate = z.infer<typeof appUpdate>;
export const appUpdateSchema = appUpdate;

const plain = { args: z.undefined(), result: appUpdate };
export const appUpdateActions = {
  getAppUpdate: plain,
  /** Answers when the check is over. */
  checkAppUpdate: plain,
  /** Starts the download and answers at once. */
  startAppUpdate: plain,
  cancelAppUpdate: plain,
  /** Asks first while a turn runs. */
  restartToUpdate: plain,
  /** Shows the release in the browser. */
  openReleasePage: { args: z.undefined(), result: z.null() },
};

export type AppUpdateActions = {
  [K in keyof typeof appUpdateActions]: {
    args: z.infer<(typeof appUpdateActions)[K]['args']>;
    result: z.infer<(typeof appUpdateActions)[K]['result']>;
  };
};
