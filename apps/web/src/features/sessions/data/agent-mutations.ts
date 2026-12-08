import { useMutation } from '@tanstack/react-query';
import type { Actions } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../platform/client';
import { useSessionPreview } from '../preview-state';

type AgentAction =
  | { type: 'send'; args: Actions['sendAgentPrompt']['args'] }
  | { type: 'stop'; args: Actions['stopAgentTurn']['args'] }
  | { type: 'answer'; args: Actions['answerAgentApproval']['args'] };

export function useCreateAgentSession() {
  return useMutation({ mutationFn: workbenchClient.agents.create });
}

export function useAgentAction() {
  return useMutation({
    mutationFn: (action: AgentAction) => {
      switch (action.type) {
        case 'send': return workbenchClient.agents.send(action.args);
        case 'stop': return workbenchClient.agents.stop(action.args);
        case 'answer': return workbenchClient.agents.answer(action.args);
      }
    },
    onSuccess: (_, action) => {
      if (action.type === 'send') useSessionPreview.getState().clearSentDraft(action.args.sessionId, action.args.prompt);
    },
  });
}
