import { json, YokaiError } from '@yokai/workbench-contract';
import type { Workbench } from '@yokai/workbench-contract';
import { inputLimits } from '../../../config/constants';

/** Use a schema-provided example when it fits in the editor. */
export function toolInputExample(schema: Workbench['tools'][number]['inputSchema']): string | undefined {
  if (typeof schema === 'boolean' || !Array.isArray(schema.examples) || schema.examples.length === 0) return undefined;
  const example = JSON.stringify(schema.examples[0], null, 2);
  return example.length <= inputLimits.toolJson ? example : undefined;
}

/** Parse JSON locally. The extension host enforces the selected tool's schema. */
export function parseToolInput(text: string) {
  try {
    return json.parse(JSON.parse(text) as unknown);
  } catch {
    throw new YokaiError('INVALID_INPUT', 'Enter valid JSON.');
  }
}
