import type { AgentTurnView } from '@yokai/workbench-contract';

type Approval = NonNullable<AgentTurnView['approval']>;

/**
 * Which call each of a turn's approvals was for. An approval names no call, so only the same command in both counts;
 * the rest are kept apart instead of being credited to a call they may not belong to.
 */
export function approvalAnswers({ approval, earlierApprovals = [], toolCalls = [] }: Pick<AgentTurnView, 'approval' | 'earlierApprovals' | 'toolCalls'>) {
  const byCall = new Map<string, Approval>();
  const rest: Approval[] = [];
  for (const settled of [...earlierApprovals, ...approval ? [approval] : []]) {
    if (settled.status === 'pending') continue;
    // A subagent's request is not about a call of this turn.
    const command = settled.view?.requester ? undefined : settled.view?.command;
    const call = command && toolCalls.find((item) => item.command === command && !byCall.has(item.id));
    if (call) byCall.set(call.id, settled);
    else rest.push(settled);
  }
  const asked = approval?.status === 'pending' && !approval.view?.requester ? approval.view?.command : undefined;
  /** The call that is waiting for the answer. Its card says so already. */
  const waiting = asked && [...toolCalls].reverse().find(({ id, command, status }) => command === asked && !byCall.has(id) && (status === 'pending' || status === 'in_progress'))?.id;
  return { byCall, rest, waiting: waiting || undefined };
}
