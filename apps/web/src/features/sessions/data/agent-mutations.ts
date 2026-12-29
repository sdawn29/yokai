import { useEffect, useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { Actions } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../platform/client';
import { useSessionPreview } from '../preview-state';

type AgentAction =
  | { type: 'resume'; args: Actions['resumeAgentSession']['args'] }
  | { type: 'send'; args: Omit<Actions['sendAgentPrompt']['args'], 'requestId'> }
  | { type: 'access'; args: Actions['setAgentAccess']['args'] }
  | { type: 'model'; args: Actions['setAgentModel']['args'] }
  | { type: 'switch'; args: Actions['switchAgent']['args'] }
  | { type: 'steer'; args: Actions['steerAgentTurn']['args'] }
  | { type: 'stop'; args: Actions['stopAgentTurn']['args'] }
  | { type: 'answer'; args: Actions['answerAgentApproval']['args'] }
  | { type: 'question'; args: Actions['answerAgentQuestion']['args'] }
  | { type: 'queue'; args: Actions['queueAgentPrompt']['args'] };

export function useCreateAgentSession() {
  return useMutation({ mutationFn: ({ signal, ...args }: Parameters<typeof workbenchClient.agents.create>[0] & { signal?: AbortSignal }) =>
    workbenchClient.agents.create(args, { signal }) });
}

export function useForkAgentSession() {
  const pending = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => pending.current?.abort(), []);
  return useMutation({
    mutationFn: (args: Omit<Actions['forkAgentSession']['args'], 'requestId'>) => {
      const controller = new AbortController();
      pending.current = controller;
      return workbenchClient.agents.fork(args, { signal: controller.signal });
    },
    onSettled: () => { pending.current = undefined; },
  });
}

export function useUpdateAgentSession() {
  return useMutation({ mutationFn: workbenchClient.agents.update });
}

export function useDeleteAgentSession() {
  return useMutation({ mutationFn: workbenchClient.agents.delete });
}

const reconnecting = new Map<string, Promise<null>>();

function resumeAgentSession(args: Actions['resumeAgentSession']['args']) {
  const pending = reconnecting.get(args.sessionId);
  if (pending) return pending;
  const request = workbenchClient.agents.resume(args).finally(() => reconnecting.delete(args.sessionId));
  reconnecting.set(args.sessionId, request);
  return request;
}

/** Messages waiting for the conversation to be summarized. They outlast the view of their thread. */
const preparing = new Map<string, AbortController>();
export const cancelPreparing = (sessionId: string) => preparing.get(sessionId)?.abort();
export const isPreparing = (sessionId: string) => preparing.has(sessionId);

function sendPrompt(args: Extract<AgentAction, { type: 'send' }>['args']) {
  if (!args.includeConversation) return workbenchClient.agents.send(args);
  const controller = new AbortController();
  preparing.set(args.sessionId, controller);
  return workbenchClient.agents.send(args, { signal: controller.signal })
    .finally(() => { if (preparing.get(args.sessionId) === controller) preparing.delete(args.sessionId); });
}

export function useAgentAction() {
  return useMutation({
    mutationFn: (action: AgentAction) => {
      switch (action.type) {
        case 'resume': return resumeAgentSession(action.args);
        case 'send': return sendPrompt(action.args);
        case 'access': return workbenchClient.agents.setAccess(action.args);
        case 'model': return workbenchClient.agents.setModel(action.args);
        case 'switch': return workbenchClient.agents.switchAgent(action.args);
        case 'steer': return workbenchClient.agents.steer(action.args);
        case 'stop': return workbenchClient.agents.stop(action.args);
        case 'answer': return workbenchClient.agents.answer(action.args);
        case 'question': return workbenchClient.agents.answerQuestion(action.args);
        case 'queue': return workbenchClient.agents.queue(action.args);
      }
    },
    onSuccess: (_, action) => {
      if (action.type !== 'send' && action.type !== 'steer') return;
      const { clearSentDraft, setAttachments, setIncluding } = useSessionPreview.getState();
      const { sessionId, prompt } = action.args;
      const attachments = action.type === 'send' ? action.args.attachments : undefined;
      if (action.type === 'send') setIncluding(sessionId, false);
      clearSentDraft(sessionId, prompt);
      // Anything added while the message was on its way stays.
      if (attachments) setAttachments(sessionId, (items) => items.filter((item) => !attachments.includes(item)));
    },
  });
}
