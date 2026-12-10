import { json, YokaiError } from '@yokai/workbench-contract';
import type { Json, Workbench } from '@yokai/workbench-contract';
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

type InputSchema = Workbench['tools'][number]['inputSchema'];
type FieldKind = 'string' | 'integer';
const objectKeywords = new Set(['type', 'properties', 'required', 'additionalProperties', 'title', 'description', 'examples']);
const stringKeywords = new Set(['type', 'title', 'description', 'examples', 'minLength', 'maxLength', 'pattern']);
const integerKeywords = new Set(['type', 'title', 'description', 'examples', 'minimum', 'maximum']);

export interface ToolField {
  name: string;
  label: string;
  kind: FieldKind;
  minimum?: number;
  maximum?: number;
  example?: string;
}

function objectValue(value: Json | undefined) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
}

function matchesKind(value: Json | undefined, kind: FieldKind): value is number | string {
  return kind === 'integer' ? typeof value === 'number' && Number.isSafeInteger(value) : typeof value === 'string';
}

function fieldLabel(name: string) {
  const label = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replaceAll('_', ' ');
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function toolFields(schema: InputSchema): ToolField[] | undefined {
  if (typeof schema === 'boolean' || schema.type !== 'object' || schema.additionalProperties !== false ||
      !Array.isArray(schema.required) || Object.keys(schema).some((key) => !objectKeywords.has(key))) return undefined;
  const properties = objectValue(schema.properties);
  const entries = Object.entries(properties ?? {});
  if (!entries.length || entries.length > 12 || entries.length !== schema.required.length) return undefined;
  const required = new Set(schema.required);
  const examples = Array.isArray(schema.examples) ? objectValue(schema.examples[0]) : undefined;
  const fields: ToolField[] = [];

  for (const [name, value] of entries) {
    const property = objectValue(value);
    if (!property || !required.has(name) || !/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(name) ||
      (property.type !== 'string' && property.type !== 'integer')) return undefined;
    const kind = property.type;
    const supported = kind === 'string' ? stringKeywords : integerKeywords;
    if (Object.keys(property).some((key) => !supported.has(key))) return undefined;
    const example = examples && Object.hasOwn(examples, name) ? examples[name] : undefined;
    const minimum = kind === 'integer' ? property.minimum : property.minLength;
    const maximum = kind === 'integer' ? property.maximum : property.maxLength;
    fields.push({
      name, label: typeof property.title === 'string' && property.title.trim() ? property.title : fieldLabel(name),
      kind, example: matchesKind(example, kind) ? String(example) : undefined,
      minimum: typeof minimum === 'number' ? minimum : undefined,
      maximum: typeof maximum === 'number' ? maximum : undefined,
    });
  }
  return fields;
}

export function fieldValues(fields: readonly ToolField[], input: Json): Record<string, string> {
  const value = objectValue(input);
  if (!value || Object.keys(value).some((name) => !fields.some((field) => field.name === name))) {
    throw new YokaiError('INVALID_INPUT', 'This JSON includes input that cannot be shown as fields.');
  }
  const entries: [string, string][] = [];
  for (const { name, label, kind } of fields) {
    if (!Object.hasOwn(value, name)) continue;
    const field = value[name];
    if (!matchesKind(field, kind) || (typeof field === 'string' && /[\r\n]/.test(field))) {
      throw new YokaiError('INVALID_INPUT', `${label} cannot be shown as a ${kind === 'integer' ? 'whole number' : 'single line of text'}.`);
    }
    entries.push([name, String(field)]);
  }
  return Object.fromEntries(entries);
}

export function toolFieldInput(fields: readonly ToolField[], values: Readonly<Record<string, string>>) {
  const errors: Record<string, string> = Object.create(null) as Record<string, string>;
  const entries: [string, string | number][] = [];
  for (const { name, kind, minimum, maximum } of fields) {
    const value = Object.hasOwn(values, name) ? values[name] : undefined;
    if (value === undefined) {
      errors[name] = kind === 'integer' ? 'Enter a whole number.' : 'Enter a value.';
      continue;
    }
    if (kind === 'integer') {
      const parsed = /^-?\d+$/.test(value) ? Number(value) : NaN;
      if (!Number.isSafeInteger(parsed)) {
        errors[name] = 'Enter a whole number.';
        entries.push([name, value]);
        continue;
      }
      if (minimum !== undefined && parsed < minimum) errors[name] = `Enter a number of at least ${minimum}.`;
      if (maximum !== undefined && parsed > maximum) errors[name] = `Enter a number of at most ${maximum}.`;
      entries.push([name, parsed]);
      continue;
    }
    const length = [...value].length;
    if (minimum !== undefined && length < minimum) {
      errors[name] = minimum === 1 ? 'Enter a value.' : `Enter at least ${minimum} characters.`;
    }
    if (maximum !== undefined && length > maximum) errors[name] = `Enter at most ${maximum} characters.`;
    entries.push([name, value]);
  }
  return { input: Object.fromEntries(entries), errors };
}
