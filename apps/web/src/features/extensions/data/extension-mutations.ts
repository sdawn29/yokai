import { useMutation, useQueryClient } from '@tanstack/react-query';
import { workbenchKeys } from '../../workbench';
import { workbenchClient } from '../../../platform/client';

export function useExtensionActions() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (action: { kind: 'add-folder' | 'add-example' } | { kind: 'enable'; id: string; enabled: boolean } | { kind: 'remove'; id: string }) => {
      switch (action.kind) {
        case 'add-folder': return workbenchClient.extensions.addFolder();
        case 'add-example': return workbenchClient.extensions.addExample();
        case 'remove': return workbenchClient.extensions.remove({ id: action.id });
        case 'enable': return workbenchClient.extensions.setEnabled({ id: action.id, enabled: action.enabled });
      }
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: workbenchKeys.snapshot() }),
  });
}

export function useExtensionCredential() {
  return useMutation({ mutationFn: workbenchClient.extensions.updateCredential });
}
