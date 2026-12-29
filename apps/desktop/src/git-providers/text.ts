/** Reading a host's answers, which are untrusted, and cutting text to what a screen takes. */
import { ProviderProblem } from './provider';

export type Record_ = Record<string, unknown>;
export const record = (value: unknown): Record_ => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ProviderProblem('failed');
  return value as Record_;
};
export const records = (value: unknown): Record_[] => {
  if (!Array.isArray(value)) throw new ProviderProblem('failed');
  return value.map(record);
};
export const string = (value: unknown) => typeof value === 'string' ? value : '';
export const list = (value: unknown) => Array.isArray(value) ? value as unknown[] : [];
/** What is not a record reads as an empty one, for the parts a host may leave out. */
export const optional = (value: unknown): Record_ => value && typeof value === 'object' && !Array.isArray(value) ? value as Record_ : {};
export const number = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;

export function webLink(value: unknown) {
  const url = URL.parse(string(value));
  return url?.protocol === 'https:' && !url.username && !url.password && url.href.length <= 2048 ? url.href : undefined;
}
/** A file's changes, left out when a screen cannot take them. */
export const fits = (diff: string) => Buffer.byteLength(JSON.stringify(diff)) <= 61_440;

/** Cuts to a number of bytes without splitting a character. */
export function clip(text: string, bytes: number) {
  const buffer = Buffer.from(text);
  return buffer.length <= bytes ? text : buffer.subarray(0, bytes).toString('utf8').replace(/�+$/, '');
}
/** Cuts to the contract's length in characters, never through one. */
export const named = (text: unknown, fallback: string, length = 120) =>
  string(text).trim().slice(0, length).replace(/[\uD800-\uDBFF]$/, '') || fallback;

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
/** How long ago, in words, for one of the host's dates or a time in milliseconds. */
export function age(value: string | number) {
  const seconds = ((typeof value === 'number' ? value : Date.parse(value)) - Date.now()) / 1000;
  if (!Number.isFinite(seconds)) return 'at an unknown time';
  for (const [unit, size] of [['year', 31_536_000], ['month', 2_592_000], ['day', 86_400], ['hour', 3600], ['minute', 60]] as const) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return 'just now';
}
