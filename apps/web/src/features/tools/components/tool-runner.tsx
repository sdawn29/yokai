import { useEffect, useRef, useState } from 'react';
import { Button, ChevronDownIcon, TextareaField } from '@yokai/ui';
import type { Workbench } from '@yokai/workbench-contract';
import { inputLimits } from '../../../config/constants';
import { workbenchClient } from '../../../platform/client';
import { useRunTool } from '../data/tool-mutations';
import { parseToolInput, toolInputExample } from '../model/tool-input';

export function ToolRunner({ tool }: { tool: Workbench['tools'][number] }) {
  const example = toolInputExample(tool.inputSchema);
  const [input, setInput] = useState(example ?? '{}');
  const [inputError, setInputError] = useState<string>();
  const operation = useRef<AbortController | undefined>(undefined);
  const { isPending, mutate, reset, data, error } = useRunTool(tool.id);
  const desktop = workbenchClient.mode === 'desktop';
  const canRun = desktop && tool.sideEffects === 'none';
  useEffect(() => () => operation.current?.abort(), []);

  function submit() {
    if (operation.current || !canRun) return;
    reset();
    setInputError(undefined);
    try {
      const parsed = parseToolInput(input);
      const controller = new AbortController();
      operation.current = controller;
      mutate({ input: parsed, signal: controller.signal }, { onSettled: () => { operation.current = undefined; } });
    } catch (failure) {
      setInputError(failure instanceof Error ? failure.message : 'Enter valid JSON.');
    }
  }

  return <>
    <h2 className="text-2xl font-semibold tracking-tight">{tool.title}</h2>
    <p className="mt-1 text-sm text-muted">{tool.description}</p>
    <div className="tool-console mt-6">
      <form onSubmit={(event) => { event.preventDefault(); submit(); }} className="ui-surface grid min-w-0 gap-4 p-4">
        <TextareaField label="JSON input" rows={6} value={input} maxLength={inputLimits.toolJson}
          onValueChange={setInput} spellCheck={false} error={inputError}
          className="max-h-64 min-h-32 font-mono [field-sizing:content]" />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" disabled={!canRun || isPending}>Run tool</Button>
          {isPending && <Button type="button" onClick={() => operation.current?.abort()}>Cancel</Button>}
          {example && <Button type="button" variant="secondary" disabled={input === example}
            onClick={() => { setInput(example); setInputError(undefined); }}>Use example</Button>}
        </div>
        {!desktop && <p className="text-sm text-muted">Open Yokai desktop to run tools.</p>}
        {tool.sideEffects !== 'none' && <p className="text-sm text-muted">This workbench runs tools declared side-effect-free.</p>}
        <details className="group border-t border-line pt-3 text-sm">
          <summary className="ui-control flex cursor-pointer list-none items-center gap-2 rounded-md text-muted hover:text-ink">
            <ChevronDownIcon size={14} className="group-open:rotate-180" aria-hidden="true" />Input schema
          </summary>
          <pre className="ui-inset mt-3 whitespace-pre-wrap break-words p-3 text-xs leading-relaxed">{JSON.stringify(tool.inputSchema, null, 2)}</pre>
        </details>
      </form>
      <section className="ui-surface min-w-0 p-4" aria-labelledby="tool-result-title">
        <h3 id="tool-result-title" className="mb-2.5 text-sm font-semibold">Result</h3>
        {error && <p role="alert" className="break-words border-l border-focus pl-2.5 text-sm leading-relaxed">{'code' in error ? String(error.code) + ' · ' : ''}{error.message}</p>}
        <p role="status" className={data !== undefined ? 'sr-only' : 'text-sm text-muted'}>
          {isPending ? 'Running tool…' : data !== undefined ? 'Tool finished.' : error ? '' : 'Run the tool to see its output here.'}
        </p>
        {data !== undefined && <pre aria-label="Tool result" tabIndex={0}
          className="ui-inset max-h-96 overflow-auto whitespace-pre-wrap break-words p-3 text-sm leading-relaxed">{JSON.stringify(data, null, 2)}</pre>}
      </section>
    </div>
  </>;
}
