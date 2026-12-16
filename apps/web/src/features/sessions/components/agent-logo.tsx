import type { ExternalAgentProvider, NativeAgentProvider } from '@yokai/workbench-contract';
import claudeLogo from '../assets/claude.svg?no-inline';
import codexLogo from '../assets/codex.svg?no-inline';
import lmStudioLogo from '../assets/lm-studio.svg?no-inline';
import ollamaLogo from '../assets/ollama.svg?no-inline';
import grokLogo from '../assets/grok.svg?no-inline';
import cursorLogo from '../assets/cursor-cube.svg?no-inline';

const providerLogos = { grok: grokLogo, codex: codexLogo, claude: claudeLogo, ollama: ollamaLogo, lmstudio: lmStudioLogo, cursor: cursorLogo } satisfies Record<ExternalAgentProvider | NativeAgentProvider, string>;

export function AgentLogo({ provider, size = 14 }: { provider: keyof typeof providerLogos; size?: number }) {
  return <img src={providerLogos[provider]} alt="" width={size} height={size} style={{ width: size, height: size }}
    className={provider === 'codex' || provider === 'ollama' ? 'object-contain invert' : 'object-contain'} />;
}
