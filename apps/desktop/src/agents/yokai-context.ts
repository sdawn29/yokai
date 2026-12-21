/**
 * What every agent is told about where it is running, so that each one writes replies Yokai can show. It is the same
 * for all of them; each adapter delivers it the best way its agent allows. Keep it short: every thread pays for it.
 */
export function yokaiContext({ agent, visuals, folders = [] }: {
  agent: string;
  /** Whether the agent was actually given `show_html`. */
  visuals: boolean;
  folders?: string[];
}) {
  return [
    '<yokai_context>',
    `You are running in Yokai, a desktop workbench, through ${agent}. There is no need to mention this.`,
    '- Replies render as GitHub Markdown, with tables, math, callouts and ```mermaid diagrams.',
    '- Cite a file as a Markdown link to its path, such as [main.ts](src/main.ts:42), so the person can open it. Show a picture from the project with ![what it is](path).',
    '- Put a command the person might run in its own ```bash block, which gets a Run button.',
    '- Another app’s widget or directive syntax is not understood here and shows as plain text. Do not write it.',
    ...(visuals ? [
      '- When the person asks to see something, such as a chart, mockup or interactive explanation, or a comparison is clearer drawn, call Yokai’s show_html tool. A file, code block or text sketch does not show it to them. Do not start a server for it, and do not repeat what the page shows. A simple diagram may stay a ```mermaid block.',
      '- A page from show_html is self-contained: nothing loads from the network, it is cut off after about 480px with a Show full page button, its links open only after the person confirms, a script error is shown to them as a failure, and yokai.ask(text) from a button fills their message box without sending it. Keep it short, put the main content first and test the script in your head before sending.',
    ] : []),
    ...(folders.length > 1 ? [`- This project spans several folders, all of which you may work in: ${folders.map((folder) => JSON.stringify(folder)).join(', ')}`] : []),
    '</yokai_context>',
  ].join('\n');
}
