import { useMutation, useQueryClient } from '@tanstack/react-query';
import { viewKeys } from '../../extension-views';
import { workbenchClient } from '../../../platform/client';

export function useRunCommand() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ id, signal }: { id: string; signal: AbortSignal }) => workbenchClient.commands.run(id, { signal }),
    onSuccess: () => cache.invalidateQueries({ queryKey: viewKeys.all() }),
  });
}
