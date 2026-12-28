/**
 * The environment for Git run as the person would run it. `GIT_DIR` and its like would point it at another
 * repository, so of Git's own variables only the ones for signing in are kept. It never prompts.
 */
export const gitEnvironment = (): NodeJS.ProcessEnv => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_') || /^GIT_(SSH|SSH_COMMAND|ASKPASS)$/.test(name))),
  GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C',
});
