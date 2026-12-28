# Local models

**Ollama and LM Studio are turned off for now.** Yokai does not show or contact them. Saved settings are kept, and saved threads open read-only.

They can be turned on only by changing the source: set `offeredNativeAgents` in `packages/workbench-contract/src/agents.ts` to `nativeAgentProvider.options` and rebuild. The rest of this page applies then.

## Ollama

1. Install [Ollama](https://ollama.com/download) and start its server.
2. In **Settings → Providers → Ollama**, choose **Get model** to download `qwen3:4b`, or name a model you have.
3. Confirm the port. The default is 11434.

`OLLAMA_NO_CLOUD=1 ollama serve` keeps Ollama to models on your Mac.

## LM Studio

1. Load a model in [LM Studio](https://lmstudio.ai/download) and start its local server under **Developer**, without an API token.
2. In **Settings → Providers → LM Studio**, enter the model's identifier.
3. Confirm the port. The default is 1234.

## Limits

Local models chat and can call MCP tools and draw pages, if the model supports tools. They cannot read or edit your files, run commands or use the browser. A turn ends after three minutes.
