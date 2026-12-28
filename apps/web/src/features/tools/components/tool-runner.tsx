import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, StatusLabel, TextareaField, TextField, Disclosure, CopyButton, Notice, Segments, PlayIcon } from '@yokai/ui';
import { effectLabels } from '../model/effect-labels';
import type { Workbench } from '@yokai/workbench-contract';
import { inputLimits } from '../../../config/constants';
import { workbenchClient } from '../../../platform/client';
import { useRunTool } from '../data/tool-mutations';
import { fieldValues, parseToolInput, toolFieldInput, toolFields, toolInputExample } from '../model/tool-input';

export function ToolRunner({ tool, tabs }: { tool: Workbench['tools'][number]; tabs?: ReactNode }) {
  const example = toolInputExample(tool.inputSchema);
  const fields = toolFields(tool.inputSchema);
  const [mode, setMode] = useState(fields ? 'fields' : 'json');
  const [input, setInput] = useState(example ?? '{}');
  const [values, setValues] = useState<Record<string, string>>({});
  const [inputError, setInputError] = useState<string>();
  const [submitted, setSubmitted] = useState(false);
  const showFields = mode === 'fields' && fields !== undefined;
  const current = showFields ? toolFieldInput(fields, values) : undefined;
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

  function submit(form: HTMLFormElement) {
    if (operation.current || !canRun) return;
    reset();
    setInputError(undefined);
    setSubmitted(true);
    try {
      const firstError = current && Object.keys(current.errors)[0];
      if (firstError) {
        const field = form.elements.namedItem(firstError);
        if (field instanceof HTMLInputElement) field.focus();
        return;
      }
      const parsed = current?.input ?? parseToolInput(input);
      if (JSON.stringify(parsed).length > inputLimits.toolJson) {
        setInputError(`Tool input exceeds ${inputLimits.toolJson.toLocaleString()} characters.`);
        return;
      }
      const controller = new AbortController();
      operation.current = controller;
      mutate({ input: parsed, signal: controller.signal }, { onSettled: () => { operation.current = undefined; } });
    } catch (failure) {
      setInputError(failure instanceof Error ? failure.message : 'Enter valid JSON.');
    }
  }

  function switchEditor() {
    if (!fields) return;
    setInputError(undefined);
    setSubmitted(false);
    if (current) {
      setInput(JSON.stringify(current.input, null, 2));
      setMode('json');
      return;
    }
    try {
      setValues(fieldValues(fields, parseToolInput(input)));
      setMode('fields');
    } catch (failure) {
      setInputError(failure instanceof Error ? failure.message : 'Could not switch to fields.');
    }
  }

  function useExample() {
    if (!example) return;
    setInputError(undefined);
    setSubmitted(false);
    if (showFields) {
      try {
        setValues(fieldValues(fields, parseToolInput(example)));
        return;
      } catch {
        setMode('json');
      }
    }
    setInput(example);
  }

  return <>
    {tabs}
    <div className="grid min-w-0 gap-1">
      <h2 className="ui-section-title wrap-break-word">{tool.title}</h2>
      <p className="wrap-break-word text-xs text-muted">{tool.description}</p>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-subtle">
        <StatusLabel tint indicator={tool.sideEffects === 'none' ? 'on' : 'attention'}>{effectLabels[tool.sideEffects]}</StatusLabel>
        <span aria-hidden="true">·</span>
        <code className="min-w-0 wrap-break-word">{tool.id}</code>
      </div>
    </div>
    <form onSubmit={(event) => { event.preventDefault(); submit(event.currentTarget); }} className="ui-surface">
      <div className="tool-console">
        <div className="min-w-0 p-3">
          <div className="mb-2 flex min-h-control flex-wrap items-center justify-between gap-2">
            <h2 className="ui-group-label">Input</h2>
            {fields && <Segments label="Input format" value={showFields ? 'fields' : 'json'} onChange={switchEditor}
              options={[{ value: 'fields', label: 'Form' }, { value: 'json', label: 'JSON' }]} />}
          </div>
          {showFields ? <div className="grid gap-2">
            {fields.map((field) => <TextField key={field.name} name={field.name} label={field.label} value={Object.hasOwn(values, field.name) ? values[field.name] ?? '' : ''}
              placeholder={field.example} inputMode={field.kind === 'integer' ? 'numeric' : undefined}
              autoComplete="off" spellCheck={false} maxLength={inputLimits.toolJson}
              error={submitted ? current?.errors[field.name] : undefined}
              onValueChange={(value) => {
                setValues((previous) => ({ ...previous, [field.name]: value }));
                setInputError(undefined);
              }} />)}
            {inputError && <Notice form="line">{inputError}</Notice>}
          </div> : <TextareaField label="JSON input" rows={4} value={input} maxLength={inputLimits.toolJson}
            onValueChange={(value) => { setInput(value); setInputError(undefined); }} spellCheck={false} error={inputError}
            className="max-h-64 min-h-28 font-mono text-xs [field-sizing:content]" />}
        </div>
        <section className="tool-result min-w-0 p-3" aria-labelledby="tool-result-title" aria-busy={isPending}>
          <div className="mb-2 flex min-h-control items-center justify-between gap-2">
            <h2 id="tool-result-title" className="ui-group-label">Result</h2>
            {data !== undefined && <span className="flex items-center gap-1">
              <StatusLabel indicator="on">Completed</StatusLabel>
              <CopyButton label="Copy result" onCopy={() => workbenchClient.agents.copyReplyCode(JSON.stringify(data, null, 2))} />
            </span>}
          </div>
          <div className="ui-inset min-h-28">
            {error && <Notice title="The tool failed">{'code' in error ? String(error.code) + ' · ' : ''}{error.message}</Notice>}
            <p role="status" className={data !== undefined || error ? 'sr-only' : 'p-3 text-ui text-muted'}>
              {isPending ? 'Running tool' : data !== undefined ? 'Tool finished.' : error ? '' : 'Run the tool to see its output here.'}
            </p>
            {data !== undefined && <pre aria-label="Tool result" tabIndex={0}
              className="max-h-96 overflow-auto whitespace-pre-wrap wrap-break-word p-3 text-xs leading-5">{JSON.stringify(metadata, null, 2)}</pre>}
            {textField && hasText && <div className="rule-t p-3">
              <h3 className="mb-2 text-xs font-semibold">{textField.title}</h3>
              <pre aria-label={textField.title} tabIndex={0}
                className="max-h-96 overflow-auto whitespace-pre text-xs leading-5">{text || 'Empty result.'}</pre>
            </div>}
          </div>
        </section>
      </div>
      <div className="rule-t flex flex-wrap items-center justify-end gap-2 px-3 py-2">
        {!desktop && <p className="mr-auto text-xs text-muted">Open Yokai desktop to run tools.</p>}
        {desktop && !runnable && <p className="mr-auto text-xs text-muted">This tool is unavailable for manual execution.</p>}
        {isPending && <Button type="button" variant="secondary" onClick={() => operation.current?.abort()}>Cancel</Button>}
        {example && <Button type="button" variant="secondary" disabled={(!showFields && input === example) || isPending}
          onClick={useExample}>Use example</Button>}
        <Button type="submit" variant="primary" disabled={!canRun || isPending}>{!isPending && <PlayIcon size={16} />}{isPending ? 'Running' : 'Run tool'}</Button>
      </div>
    </form>
    <Disclosure summary="Input schema" className="-mt-4 text-xs" triggerClassName="px-3 text-muted hover:text-ink">
      <pre className="ui-inset mt-2 whitespace-pre-wrap break-words p-3 text-xs leading-5">{JSON.stringify(tool.inputSchema, null, 2)}</pre>
    </Disclosure>
  </>;
}
