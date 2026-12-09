import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { workbenchClient } from '../../../platform/client';

const projectKeys = { list: () => ['projects', 'list'] as const };
const projectsOptions = () => queryOptions({
  queryKey: projectKeys.list(),
  queryFn: workbenchClient.projects.list,
  staleTime: Infinity,
});

export function useProjects() {
  return useQuery(projectsOptions());
}

export function usePickProjectFolders() {
  return useMutation({ mutationFn: workbenchClient.projects.pickFolders });
}

export function useAddProject() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: workbenchClient.projects.add,
    onSuccess: () => cache.invalidateQueries({ queryKey: projectKeys.list() }),
  });
}

export function useRemoveProject() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: workbenchClient.projects.remove,
    onSuccess: () => cache.invalidateQueries({ queryKey: projectKeys.list() }),
  });
}
