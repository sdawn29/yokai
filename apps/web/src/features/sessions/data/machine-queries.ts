import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { workbenchClient } from '../../../platform/client';

const key = (machineId?: string, projectId?: string) => ['machine-project', machineId, projectId];

/** A local project as a paired Mac has it, and cloning it there when it does not. */
export function useMachineProject(machineId: string | undefined, projectId: string | undefined, connected: boolean) {
  const cache = useQueryClient();
  const found = useQuery({
    queryKey: key(machineId, projectId),
    queryFn: () => workbenchClient.remote.machineProject({ machineId: machineId!, projectId: projectId! }),
    enabled: Boolean(machineId && projectId && connected), retry: false,
  });
  const clone = useMutation({
    mutationFn: workbenchClient.remote.cloneToMachine,
    onSuccess: (state, args) => cache.setQueryData(key(args.machineId, args.projectId), state),
  });
  return { found, clone };
}
