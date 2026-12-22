import { z } from 'zod';

export const contributionId = z.string().max(120).regex(/^[a-z0-9-]+\.[a-z0-9-]+\.[a-z0-9-]+(?:\.[a-z0-9-]+)*$/);
export const title = z.string().trim().min(1).max(120);
export const message = z.string().max(4096);
export const json = z.json();
export type Json = z.infer<typeof json>;
