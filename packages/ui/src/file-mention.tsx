import { FileTypeIcon } from './file-icons';

/** A file named within a line of text: its icon and name, set on the line's baseline. Put it in an `.ui-mention`. */
export function FileMention({ path, name }: { path: string; name: string }) {
  return <>
    <FileTypeIcon path={path} />
    <span>{name}</span>
  </>;
}
