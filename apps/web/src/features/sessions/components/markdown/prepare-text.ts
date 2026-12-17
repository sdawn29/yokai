/** Code, where backslashes are only text. A fence still streaming runs to the end. */
const code = /(^ {0,3}(`{3,}|~{3,})[^\n]*(?:\n[\s\S]*?(?:^ {0,3}\2[`~]*[ \t]*$|(?![\s\S])))?|(`+)(?:(?!\n[ \t]*\n)[\s\S])*?\3(?!`))/m;

/**
 * What the parser needs done to prose first. It drops a `<script>` or `<style>` tag written inside a line but leaves
 * what was between as text, so those go whole. And it reads math between dollars only, so `\(…\)` and `\[…\]`,
 * which agents write as often, become dollars.
 */
export function prepareText(markdown: string) {
  if (!markdown.includes('\\') && !markdown.includes('<')) return markdown;
  const parts = markdown.split(new RegExp(code.source, 'gm'));
  let result = '';
  // Splitting with three groups gives prose, the code, its two delimiters, then prose again.
  for (let index = 0; index < parts.length; index += 4) {
    result += (parts[index] ?? '')
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
      .replace(/(?<!\\)\\\[([\s\S]+?)(?<!\\)\\\]/g, (_match, body: string) => `$$${body}$$`)
      .replace(/(?<!\\)\\\((.+?)(?<!\\)\\\)/g, (_match, body: string) => `$${body.trim()}$`);
    result += parts[index + 1] ?? '';
  }
  return result;
}
