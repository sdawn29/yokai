import { constants } from 'node:fs';
import { lstat, open, opendir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { projectSkillLimits, projectSkillName, YokaiError } from '@yokai/workbench-contract';
import type { ProjectSkill } from '@yokai/workbench-contract';
import { describeFolder } from './project-store';
import type { StoredFolder } from './project-store';

const directoryEntries = 256;

function skillDirectory(root: string) {
  return path.join(root, '.agents', 'skills');
}

function checkCancelled(signal: AbortSignal) {
  if (signal.aborted) throw new YokaiError('CANCELLED', 'Skill lookup cancelled.');
}

async function isLocalDirectory(directory: string) {
  return await realpath(directory).catch(() => undefined) === directory &&
    Boolean(await lstat(directory).then((stat) => stat.isDirectory(), () => false));
}

export async function listProjectSkills(folders: readonly StoredFolder[], signal: AbortSignal) {
  const skills: ProjectSkill[] = [];
  let limited = false;

  for (const folder of folders) {
    checkCancelled(signal);
    const directory = skillDirectory(folder.root);
    if (!await isLocalDirectory(directory)) continue;
    const entries = await opendir(directory).catch(() => undefined);
    if (!entries) continue;
    let scanned = 0;
    const summary = describeFolder(folder);
    for await (const entry of entries) {
      checkCancelled(signal);
      if (++scanned > directoryEntries) {
        limited = true;
        break;
      }
      if (!entry.isDirectory() || !projectSkillName.safeParse(entry.name).success) continue;
      const skill = path.join(directory, entry.name);
      if (!await isLocalDirectory(skill)) continue;
      const stat = await lstat(path.join(skill, 'SKILL.md')).catch(() => undefined);
      if (!stat?.isFile()) continue;
      if (skills.length === projectSkillLimits.entries) return { skills: sortSkills(skills), limited: true };
      skills.push({ folder: summary, name: entry.name });
    }
  }
  checkCancelled(signal);
  return { skills: sortSkills(skills), limited };
}

function sortSkills(skills: ProjectSkill[]) {
  return skills.sort((first, second) => first.name.localeCompare(second.name));
}

export async function readProjectSkill(folders: readonly StoredFolder[], folderId: string, name: string, signal: AbortSignal) {
  checkCancelled(signal);
  const folder = folders.find(({ id }) => id === folderId);
  if (!folder || !projectSkillName.safeParse(name).success) throw new YokaiError('NOT_FOUND', 'This project skill is unavailable.');
  const directory = path.join(skillDirectory(folder.root), name);
  const filename = path.join(directory, 'SKILL.md');
  if (!await isLocalDirectory(directory)) throw new YokaiError('NOT_FOUND', 'This project skill is unavailable.');
  const expected = await lstat(filename, { bigint: true }).catch(() => undefined);
  if (!expected?.isFile()) throw new YokaiError('NOT_FOUND', 'This project skill is unavailable.');
  checkCancelled(signal);
  const file = await open(filename, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(() => undefined);
  if (!file) throw new YokaiError('NOT_FOUND', 'Could not open this project skill.');
  try {
    const opened = await file.stat({ bigint: true });
    if (!opened.isFile() || expected.dev !== opened.dev || expected.ino !== opened.ino) {
      throw new YokaiError('FORBIDDEN', 'The skill file changed while opening it.');
    }
    const bytes = Buffer.alloc(projectSkillLimits.fileBytes + 1);
    let length = 0;
    while (length < bytes.length) {
      checkCancelled(signal);
      const { bytesRead } = await file.read(bytes, length, bytes.length - length, length);
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length > projectSkillLimits.fileBytes) throw new YokaiError('INVALID_INPUT', 'SKILL.md exceeds 16 KiB.');
    const current = await lstat(filename, { bigint: true }).catch(() => undefined);
    if (!current?.isFile() || current.dev !== opened.dev || current.ino !== opened.ino ||
        current.mtimeNs !== opened.mtimeNs || current.size !== opened.size || !await isLocalDirectory(directory)) {
      throw new YokaiError('FORBIDDEN', 'The skill file changed while reading it.');
    }
    checkCancelled(signal);
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length)).replace(/\r\n?/g, '\n');
    } catch {
      throw new YokaiError('INVALID_OUTPUT', 'SKILL.md must contain UTF-8 text.');
    }
    if (!text.trim() || text.includes('\0')) throw new YokaiError('INVALID_OUTPUT', 'SKILL.md must contain readable text.');
    return text;
  } finally {
    await file.close();
  }
}
