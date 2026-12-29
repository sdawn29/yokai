import { z } from 'zod';
import { repository } from './repository.ts';

const latest = 'https://api.github.com/repos/sdawn29/yokai/releases/latest';

const published = z.object({
  tag_name: z.string().regex(/^v\d+\.\d+\.\d+$/),
  assets: z.array(z.object({
    name: z.string(), size: z.number().int().positive(), browser_download_url: z.string().startsWith(`${repository}/releases/download/`),
  })),
});

export interface Release { version: string; megabytes: number; url: string }

/** The version and disk image in GitHub's answer. It throws when either is missing, so a page never links to nothing. */
export function parseRelease(answer: unknown): Release {
  const { tag_name: tag, assets } = published.parse(answer);
  const version = tag.slice(1);
  const image = assets.find(({ name }) => name === `Yokai-${version}-arm64.dmg`);
  if (!image) throw new Error(`Release ${tag} has no disk image for Apple silicon.`);
  return { version, megabytes: Math.round(image.size / 1e6), url: image.browser_download_url };
}

export async function latestRelease(request: typeof fetch = fetch): Promise<Release> {
  const response = await request(latest, { headers: { accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}.`);
  return parseRelease(await response.json());
}
