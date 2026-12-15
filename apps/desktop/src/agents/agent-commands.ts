import { agentCommandLimits, agentCommandSchema } from '@yokai/workbench-contract';
import type { AgentCommand } from '@yokai/workbench-contract';

/** Agents describe commands freely, so anything that cannot be typed or shown is dropped. */
export function agentCommands(available: readonly { name: string; description: string }[]) {
  const commands = new Map<string, AgentCommand>();
  for (const { name, description } of available) {
    // Some agents include the slash; the composer adds its own.
    const command = agentCommandSchema.safeParse({ name: name.replace(/^\/+/, ''), description: description.trim().slice(0, agentCommandLimits.description) });
    if (command.success) commands.set(command.data.name, command.data);
    if (commands.size === agentCommandLimits.commands) break;
  }
  return [...commands.values()];
}
