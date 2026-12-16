import { useQuery } from '@tanstack/react-query';
import type { ProjectSkill } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../platform/client';
import { projectFolderLabel } from '../../projects/project-folder-label';
import { skillDescription } from '../data/skill-description';

/** What the card beside a skill says. The file is read only once the skill is pointed at. */
export function SkillCard({ projectId, skill }: { projectId: string; skill: ProjectSkill }) {
  const text = useQuery({
    queryKey: ['projects', projectId, 'skill-text', skill.folder.id, skill.name], retry: false, staleTime: 60_000,
    queryFn: () => workbenchClient.projects.readSkill({ projectId, folderId: skill.folder.id, name: skill.name }),
  });
  const description = text.data ? skillDescription(text.data) : undefined;
  return <div className="grid w-64 gap-1 p-2.5">
    <span className="flex items-baseline justify-between gap-2">
      <span className="min-w-0 truncate font-semibold text-ink">/{skill.name}</span>
      <span className="shrink-0 text-caption text-subtle">{projectFolderLabel(skill.folder)}</span>
    </span>
    <span className="line-clamp-6 text-caption text-muted">
      {text.isPending ? 'Reading the skill…' : description ?? 'This skill has no description.'}
    </span>
  </div>;
}
