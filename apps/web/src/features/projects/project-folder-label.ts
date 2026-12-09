import type { ProjectFolder } from '@yokai/workbench-contract';

export function projectFolderLabel({ name, parent }: ProjectFolder) {
  return parent ? name + ' · ' + parent : name;
}
