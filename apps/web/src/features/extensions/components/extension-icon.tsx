import { BlocksIcon, GithubIcon, GitlabIcon, JiraIcon } from '@yokai/ui';
import type { ExtensionIconName } from '@yokai/workbench-contract';
import { YokaiMark } from '../../../app/yokai-mark';

const icons = { github: GithubIcon, gitlab: GitlabIcon, jira: JiraIcon, yokai: YokaiMark };

export function ExtensionTile({ icon, large = false }: { icon?: ExtensionIconName; large?: boolean }) {
  const Icon = icon ? icons[icon] : BlocksIcon;
  return <span aria-hidden="true" className={`grid shrink-0 place-items-center bg-raised ui-squircle ${large ? 'size-12 rounded-field' : 'size-8 rounded-control'}`}>
    <Icon size={large ? 24 : 16} />
  </span>;
}
