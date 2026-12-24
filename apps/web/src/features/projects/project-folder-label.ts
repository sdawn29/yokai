import type { Project, ProjectFolder } from '@yokai/workbench-contract';

export function projectFolderLabel({ name, parent }: ProjectFolder) {
  return parent ? name + ' · ' + parent : name;
}

/** A project's name, with its folder when another has the same name. */
export function projectTitle(project: Project, projects: readonly Project[]) {
  const folder = project.folders[0];
  const duplicate = projects.some(({ id, name }) => id !== project.id && name === project.name);
  return duplicate && folder ? project.name + ' · ' + projectFolderLabel(folder) : project.name;
}
