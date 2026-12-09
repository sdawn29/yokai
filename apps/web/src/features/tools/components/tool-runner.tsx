import { useEffect, useRef, useState } from 'react';
import { Button, ChevronDownIcon, PageHeading, StatusLabel, TerminalIcon, TextareaField } from '@yokai/ui';
import type { Workbench } from '@yokai/workbench-contract';
import { inputLimits } from '../../../config/constants';
import { workbenchClient } from '../../../platform/client';
import { useRunTool } from '../data/tool-mutations';
import { parseToolInput, toolInputExample } from '../model/tool-input';

const effectLabels = { none: 'No side effects', read: 'Reads data', write: 'Writes data' } as const;

export function ToolRunner({ tool }: { tool: Workbench['tools'][number] }) {
  const example = toolInputExample(tool.inputSchema);
  const [input, setInput] = useState(example ?? '{}');
  const [inputError, setInputError] = useState<string>();
  const operation = useRef<AbortController | undefined>(undefined);
  const { isPending, mutate, reset, data, error } = useRunTool(tool.id);
  const desktop = workbenchClient.mode === 'desktop';
  const runnable = tool.sideEffects === 'none' || tool.credentialRead === true;
  const canRun = desktop && runnable;
  const textField = tool.resultText;
  const result = data && typeof data === 'object' && !Array.isArray(data) ? data : undefined;
  const text = textField && result && Object.hasOwn(result, textField.field) ? result[textField.field] : undefined;
  const hasText = typeof text === 'string';
  const metadata = hasText && textField && result
    ? Object.fromEntries(Object.entries(result).filter(([key]) => key !== textField.field)) : data;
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
    <PageHeading title={tool.title} description={tool.description} icon={<TerminalIcon size={17} />} metadata={<>
      <code className="min-w-0 wrap-break-word rounded-control bg-raised px-1.5 text-xs leading-5 text-muted">{tool.id}</code>
      <StatusLabel indicator={tool.sideEffects === 'none' ? 'on' : 'attention'}>
        {effectLabels[tool.sideEffects]}
      </StatusLabel>
    </>} />
    <form onSubmit={(event) => { event.preventDefault(); submit(); }} className="ui-surface mt-4">
      <div className="tool-console">
        <div className="min-w-0 p-3">
          <TextareaField label="JSON input" rows={4} value={input} maxLength={inputLimits.toolJson}
            onValueChange={(value) => { setInput(value); setInputError(undefined); }} spellCheck={false} error={inputError}
            className="max-h-64 min-h-28 font-mono text-xs [field-sizing:content]" />
        </div>
        <section className="tool-result min-w-0 p-3" aria-labelledby="tool-result-title" aria-busy={isPending}>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <h3 id="tool-result-title" className="text-xs font-semibold">Result</h3>
            {data !== undefined && <span className="text-xs text-subtle">JSON</span>}
          </div>
          <div className="ui-inset min-h-28">
            {error && <p role="alert" className="wrap-break-word border-l border-focus p-2.5 text-sm leading-relaxed">{'code' in error ? String(error.code) + ' · ' : ''}{error.message}</p>}
            <p role="status" className={data !== undefined || error ? 'sr-only' : 'p-2.5 text-[13px] text-muted'}>
              {isPending ? 'Running tool…' : data !== undefined ? 'Tool finished.' : error ? '' : 'Run the tool to see its output here.'}
            </p>
            {data !== undefined && <pre aria-label="Tool result" tabIndex={0}
              className="max-h-96 overflow-auto whitespace-pre-wrap wrap-break-word p-2.5 text-xs leading-5 focus-visible:-outline-offset-2">{JSON.stringify(metadata, null, 2)}</pre>}
            {textField && hasText && <div className="rule-t p-2.5">
              <h4 className="mb-1.5 text-xs font-semibold">{textField.title}</h4>
              <pre aria-label={textField.title} tabIndex={0}
                className="max-h-96 overflow-auto whitespace-pre text-xs leading-5 focus-visible:-outline-offset-2">{text || 'Empty result.'}</pre>
            </div>}
          </div>
        </section>
      </div>
      <div className="rule-t flex flex-wrap items-center justify-end gap-1.5 px-3 py-2">
        {!desktop && <p className="mr-auto text-xs text-muted">Open Yokai desktop to run tools.</p>}
        {desktop && !runnable && <p className="mr-auto text-xs text-muted">This tool is unavailable for manual execution.</p>}
        {isPending && <Button type="button" onClick={() => operation.current?.abort()}>Cancel</Button>}
        {example && <Button type="button" variant="secondary" disabled={input === example || isPending}
          onClick={() => { setInput(example); setInputError(undefined); }}>Use example</Button>}
        <Button type="submit" variant="primary" disabled={!canRun || isPending}>{isPending ? 'Running…' : 'Run tool'}</Button>
      </div>
    </form>
    <details className="group mt-2 text-xs">
      <summary className="ui-control flex min-h-control cursor-pointer list-none items-center gap-2 rounded-control px-2 text-muted hover:bg-panel hover:text-ink">
        <ChevronDownIcon size={14} className="group-open:rotate-180" aria-hidden="true" />Input schema
      </summary>
      <pre className="ui-inset mt-1.5 whitespace-pre-wrap break-words p-2.5 text-xs leading-5">{JSON.stringify(tool.inputSchema, null, 2)}</pre>
    </details>
  </>;
}
