import { z } from 'zod';

const envSchema = z.strictObject({ baseUrl: z.string().startsWith('/') });

/** Vite substitutes these public build-time values into the renderer. */
export const webEnv = envSchema.parse({ baseUrl: import.meta.env.BASE_URL });
