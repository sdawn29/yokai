/** Has zsh and bash say which command started and how it ended, for the terminal's failure notice and its tab's name. */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { shellReport } from '@yokai/workbench-contract';

const start = String.raw`\033]${shellReport};C;%s\007`;
const end = String.raw`\033]${shellReport};D;%s\007`;

/**
 * zsh reads this first, from a folder of Yokai's. It puts the person's own folder back before anything else, so the rest of
 * their setup is read as it always is.
 */
const zsh = String.raw`if [[ -n "${'$'}{YOKAI_ZDOTDIR+set}" ]]; then
  builtin export ZDOTDIR="$YOKAI_ZDOTDIR"
  builtin unset YOKAI_ZDOTDIR
else
  builtin unset ZDOTDIR
fi
{
  [[ ! -r "${'$'}{ZDOTDIR-$HOME}/.zshenv" ]] || builtin source "${'$'}{ZDOTDIR-$HOME}/.zshenv"
} always {
  if [[ -o interactive ]]; then
    __yokai_preexec() {
      builtin emulate -L zsh
      builtin local line="${'$'}{1//[[:cntrl:]]/ }"
      builtin printf '${start}' "${'$'}{line[1,500]}"
    }
    __yokai_precmd() {
      builtin printf '${end}' "$?"
    }
    builtin typeset -ga preexec_functions precmd_functions
    preexec_functions+=(__yokai_preexec)
    precmd_functions+=(__yokai_precmd)
  fi
}
`;

/** Read at every prompt, as the person's own prompt command may keep a copy of ours. Needs bash 4.4, which added PS0. */
const bash = String.raw`if [ "${'$'}{BASH_VERSINFO[0]}" -gt 4 ] || { [ "${'$'}{BASH_VERSINFO[0]}" -eq 4 ] && [ "${'$'}{BASH_VERSINFO[1]}" -ge 4 ]; }; then
  if [ -z "${'$'}{__yokai_ready-}" ]; then
    __yokai_ready=1
    # Ahead of anything the person's setup put before it, which would change the code it reads.
    PROMPT_COMMAND="$__yokai_prompt;${'$'}{PROMPT_COMMAND//"$__yokai_prompt"/:}"
    # A shell started inside this one is left alone.
    export -n PROMPT_COMMAND YOKAI_SHELL_HOOK
    __yokai_last() { HISTTIMEFORMAT= builtin history 1; }
    __yokai_start() {
      local line=''
      # A command kept out of the history is not named.
      [ "$(__yokai_last)" = "$__yokai_before" ] || line=$(__yokai_last | sed '1s/^ *[0-9]*\** *//')
      line=${'$'}{line//[[:cntrl:]]/ }
      printf '${start}' "${'$'}{line:0:500}"
    }
    PS0="${'$'}{PS0-}"'$(__yokai_start)'
  fi
  __yokai_before=$(__yokai_last)
  printf '${end}' "$__yokai_code"
fi
return "$__yokai_code"
`;
const bashPrompt = '__yokai_code=$?; if [ -r "${YOKAI_SHELL_HOOK-}" ]; then . "$YOKAI_SHELL_HOOK"; fi';
const bashText = `__yokai_prompt='${bashPrompt}'\n${bash}`;

/** The environment that has the shell report. Any other shell gets its own, and goes without. */
export function reportingEnv(shell: string, env: Record<string, string>, folder: string): Record<string, string> {
  const name = path.basename(shell);
  if (name !== 'zsh' && name !== 'bash') return env;
  const file = path.join(folder, name === 'zsh' ? '.zshenv' : 'hook.bash');
  try {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    writeFileSync(file, name === 'zsh' ? zsh : bashText, { mode: 0o600 });
  } catch {
    // The terminal matters more than what it reports.
    return env;
  }
  if (name === 'bash') return { ...env, YOKAI_SHELL_HOOK: file, PROMPT_COMMAND: bashPrompt };
  return { ...env, ...(env.ZDOTDIR !== undefined && { YOKAI_ZDOTDIR: env.ZDOTDIR }), ZDOTDIR: folder };
}
