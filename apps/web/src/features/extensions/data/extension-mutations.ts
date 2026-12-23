import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { workbenchKeys } from '../../workbench';
import { workbenchClient } from '../../../platform/client';

const libraryKey = ['extensions', 'library'] as const;

/** What the added folders hold. Read again each time the page is opened, as folders change outside Yokai. */
export function useExtensionLibrary() {
  return useQuery({ queryKey: libraryKey, queryFn: () => workbenchClient.extensions.library(), staleTime: 0 });
}

type Action = { kind: 'add-folder' | 'add-example' } | { kind: 'enable'; id: string; enabled: boolean }
  | { kind: 'remove'; id: string } | { kind: 'install'; folder: string; id: string } | { kind: 'remove-folder'; folder: string };

export function useExtensionActions() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (action: Action) => {
      switch (action.kind) {
        case 'add-folder': return workbenchClient.extensions.addFolder();
        case 'add-example': return workbenchClient.extensions.addExample();
        case 'install': return workbenchClient.extensions.install({ folder: action.folder, id: action.id });
        case 'remove-folder': return workbenchClient.extensions.removeFolder({ folder: action.folder });
        case 'remove': return workbenchClient.extensions.remove({ id: action.id });
        case 'enable': return workbenchClient.extensions.setEnabled({ id: action.id, enabled: action.enabled });
      }
    },
    onSuccess: () => Promise.all([
      cache.invalidateQueries({ queryKey: workbenchKeys.snapshot() }),
      cache.invalidateQueries({ queryKey: libraryKey }),
    ]),
  });
}

export function useExtensionCredential(onSaved: () => void) {
  return useMutation({ mutationFn: workbenchClient.extensions.updateCredential, onSuccess: onSaved });
}
