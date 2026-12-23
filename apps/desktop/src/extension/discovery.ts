import { createReadStream } from 'node:fs';
import { open, readdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import type { ExtensionManifest } from '@yokai/sdk';
import { YokaiError } from '@yokai/workbench-contract';
import { fitsJsonBudget, manifestSchema } from '../shared/validation';

export interface Candidate {
  root: string;
  entry: string;
  manifest: ExtensionManifest;
  /** Of the manifest and the entry file, so a change to either asks for trust again. */
  hash: string;
}

async function extensionFile(root: string, relative: string) {
  const file = await realpath(path.join(root, relative));
  const location = path.relative(root, file);
  if (!location || location === '..' || location.startsWith('..' + path.sep) ||
      path.isAbsolute(location) || !(await stat(file)).isFile()) {
    throw new YokaiError('INVALID_MANIFEST', 'Manifest and entry must be regular files inside the selected folder');
  }
  return file;
}

export async function discover(directory: string): Promise<Candidate> {
  try {
    const root = await realpath(directory);
    const file = await extensionFile(root, 'yokai.json');
    const handle = await open(file, 'r');
    let value: unknown;
    const hash = createHash('sha256');
    try {
      const maxBytes = 65_536;
      // A bounded stream also covers files that grow during discovery.
      const chunks: Buffer[] = [];
      for await (const chunk of handle.createReadStream({ end: maxBytes, autoClose: false })) {
        chunks.push(Buffer.from(chunk as Uint8Array));
      }
      const buffer = Buffer.concat(chunks);
      if (buffer.length > maxBytes) throw new YokaiError('INVALID_MANIFEST', 'Manifest exceeds 64 KiB');
      hash.update(buffer);
      value = JSON.parse(buffer.toString('utf8'));
    } finally {
      await handle.close();
    }
    if (!fitsJsonBudget(value, 110_000)) throw new YokaiError('INVALID_MANIFEST', 'Manifest exceeds structural limits');
    const parsed = manifestSchema.safeParse(value);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new YokaiError('INVALID_MANIFEST', issue ? `${issue.path.join('.')}: ${issue.message}` : 'Invalid manifest');
    }
    const entry = await extensionFile(root, parsed.data.main);
    for await (const chunk of createReadStream(entry)) hash.update(chunk as Uint8Array);
    return { root, manifest: parsed.data, entry, hash: hash.digest('hex') };
  } catch (error) {
    if (error instanceof YokaiError) throw error;
    throw new YokaiError('INVALID_MANIFEST', 'Cannot read yokai.json or its compiled entry point');
  }
}

/** The extensions in a folder: the folder itself when it is one, else its subfolders that have a manifest. */
export async function scanFolder(folder: string) {
  const hasManifest = (directory: string) => stat(path.join(directory, 'yokai.json')).then(() => true, () => false);
  const roots = await hasManifest(folder) ? [folder]
    : (await readdir(folder, { withFileTypes: true }).catch(() => []))
      .filter((entry) => entry.isDirectory()).map((entry) => path.join(folder, entry.name)).sort();
  const candidates: Candidate[] = [];
  let unreadable = 0;
  for (const root of roots) {
    if (candidates.length === 64 || !await hasManifest(root)) continue;
    const candidate = await discover(root).catch(() => undefined);
    if (!candidate) unreadable++;
    else if (!candidates.some(({ manifest }) => manifest.id === candidate.manifest.id)) candidates.push(candidate);
  }
  return { candidates, unreadable };
}

export async function verifyEntry(candidate: Candidate) {
  if (await extensionFile(candidate.root, candidate.manifest.main) !== candidate.entry) {
    throw new YokaiError('INVALID_MANIFEST', 'Extension entry location changed after trust was granted');
  }
}
