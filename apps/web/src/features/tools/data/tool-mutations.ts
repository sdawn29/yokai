import { useMutation } from '@tanstack/react-query';
import type { Json } from '@yokai/workbench-contract';
import { workbenchClient } from '../../../platform/client';

export function useRunTool(id: string) {
  return useMutation({
    mutationFn: ({ input, signal }: { input: Json; signal: AbortSignal }) =>
      workbenchClient.tools.run({ id, input }, { signal }),
  });
}
