import { agentQuestionsSchema, questionLimits } from '@yokai/workbench-contract';
import type { AgentAnswer, AgentQuestion } from '@yokai/workbench-contract';

type Fields = Record<string, unknown>;
const record = (value: unknown): value is Fields => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown) => typeof value === 'string' && value.trim() ? value : undefined;

/** Choices come as titled `oneOf`/`anyOf` entries or as a plain `enum`. */
function options(schema: Fields) {
  const titled = schema.oneOf ?? schema.anyOf;
  if (Array.isArray(titled)) {
    return titled.map((option) => record(option)
      ? { value: option.const, label: option.title ?? option.const, ...(text(option.description) && { description: option.description }) }
      : {});
  }
  return Array.isArray(schema.enum) ? schema.enum.map((value) => ({ value, label: value })) : undefined;
}

/** An agent's own multiple-choice questions, or nothing when they cannot be shown in full. Each takes a typed answer too. */
export function questionsFromChoices(asked: readonly {
  question: string; header?: string; multiSelect?: boolean | null; options: readonly { label: string; description?: string }[];
}[]) {
  const shown = agentQuestionsSchema.safeParse(asked.map((item, index) => ({
    key: `question_${index}`, title: item.header?.slice(0, questionLimits.title) || undefined, prompt: item.question,
    ...(item.multiSelect && { multiple: true }),
    options: item.options.map(({ label, description }) => ({ value: label, label, description: description || undefined })),
    otherKey: `question_${index}_custom`,
  }))).data;
  // Two choices with one label could not be told apart in the card or in the answer.
  if (!shown || shown.some(({ options: choices }) => new Set(choices?.map(({ value }) => value)).size !== choices?.length)) return;
  return shown;
}

/** The questions in a form, or nothing when Yokai cannot show all of it. */
export function questionsFromForm(request: { message: string; requestedSchema?: unknown; [key: string]: unknown }): { questions: AgentQuestion[]; intro?: string } | undefined {
  const schema = record(request.requestedSchema) ? request.requestedSchema : undefined;
  if (!schema || !record(schema.properties)) return;
  const required = Array.isArray(schema.required) ? schema.required : [];
  const fields: (AgentQuestion & { described?: string })[] = [];
  for (const [key, field] of Object.entries(schema.properties)) {
    if (!record(field)) return;
    const multiple = field.type === 'array' && record(field.items);
    const choices = multiple ? options(field.items as Fields) : field.type === 'string' ? options(field) : undefined;
    if (multiple ? !choices : field.type !== 'string') return;
    // Claude Code sends each question's own "Other" box as a text field named after it.
    const choice = !choices && fields.find((item) => item.options && `${item.key}_custom` === key);
    if (choice) {
      choice.otherKey = key;
      continue;
    }
    const title = text(field.title)?.slice(0, questionLimits.title);
    fields.push({
      key, title, prompt: '', described: text(field.description),
      ...(multiple && { multiple: true }), ...(required.includes(key) && { required: true }),
      ...(choices && { options: choices as AgentQuestion['options'] }),
    });
  }
  const only = fields.length === 1 && !fields[0]!.described;
  // Claude Code's own questions come with a stock message. A server's message says what its form is for.
  const own = fields.every(({ key }) => key.startsWith('question_'));
  const questions = fields.map(({ described, ...field }) => ({
    ...field, prompt: only ? request.message : described ?? field.title ?? field.key,
  }));
  const parsed = agentQuestionsSchema.safeParse(questions);
  const intro = only || own ? undefined : text(request.message);
  if (!parsed.success || (intro?.length ?? 0) > questionLimits.prompt) return;
  // Two choices with one value could not be told apart in the card or in the answer.
  if (parsed.data.some(({ options: choices }) => choices && new Set(choices.map(({ value }) => value)).size !== choices.length)) return;
  return { questions: parsed.data, ...(intro && { intro }) };
}

export function formContent(questions: AgentQuestion[], answers: AgentAnswer[]) {
  const content: Record<string, string | string[]> = {};
  questions.forEach((question, index) => {
    const { picks, text: typed } = answers[index]!;
    if (question.multiple && picks.length) content[question.key] = picks;
    else if (question.options && picks[0] !== undefined) content[question.key] = picks[0];
    const custom = question.options ? question.otherKey : question.key;
    if (custom && typed?.trim()) content[custom] = typed.trim();
  });
  return content;
}
