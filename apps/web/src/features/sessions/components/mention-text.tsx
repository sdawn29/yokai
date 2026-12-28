import { useContext } from 'react';
import { FileMention, PlainButton } from '@yokai/ui';
import { splitMentions } from '@yokai/workbench-contract';
import { ReplyContext } from './markdown/context';

/** A sent message, with the files it names as chips that open them. */
export function MentionText({ text }: { text: string }) {
  const openFile = useContext(ReplyContext)?.openFile;
  return <>{splitMentions(text).map((part, index) => typeof part === 'string' ? part
    : <PlainButton key={index} title={part.path} disabled={!openFile} onClick={() => openFile?.(part.path)}
      className="ui-mention cursor-pointer border-0 bg-transparent p-0 text-[length:inherit] text-inherit hover:underline disabled:cursor-default disabled:no-underline">
      <FileMention path={part.path} name={part.name} />
    </PlainButton>)}</>;
}
