import { YokaiError } from '@yokai/workbench-contract';

export class ContextWindowError extends YokaiError {
  constructor() {
    super('INVALID_INPUT', 'The model’s context window is full.');
  }
}

export function reportsContextOverflow(value: unknown) {
  return typeof value === 'string' &&
    /\b(?:context_window_exceeded|contextWindowExceeded|context window (?:is full|(?:was )?exceeded)|maximum context length|prompt is too long|input length exceeds (?:the )?(?:model.?s )?context)\b/i.test(value.slice(0, 4096));
}
