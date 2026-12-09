import type { ExternalAgentProvider, NativeAgentProvider } from '@yokai/workbench-contract';
import claudeLogo from '../assets/claude.svg?no-inline';
import codexLogo from '../assets/codex.svg?no-inline';
import lmStudioLogo from '../assets/lm-studio.svg?no-inline';
import ollamaLogo from '../assets/ollama.svg?no-inline';
import cursorCube from '../assets/cursor-cube.svg?no-inline';

const providerLogos = { cursor: cursorCube, codex: codexLogo, claude: claudeLogo, ollama: ollamaLogo, lmstudio: lmStudioLogo } satisfies Record<ExternalAgentProvider | NativeAgentProvider, string>;

export function AgentLogo({ provider }: { provider: keyof typeof providerLogos }) {
  return <img src={providerLogos[provider]} alt="" width={14} height={14}
    className={provider === 'cursor' || provider === 'lmstudio' ? 'size-3.5 object-contain' : 'size-3.5 object-contain invert'} />;
}
