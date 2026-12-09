import { ExtensionError } from '@yokai/sdk';
import type { ExtensionModule, Json } from '@yokai/sdk';

function isObject(value: Json | undefined): value is Record<string, Json> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function pullRequest(value: Json, number: number, repository: string) {
  const sha = /^[a-f0-9]{40}$/;
  if (!isObject(value) || value.number !== number || typeof value.title !== 'string' ||
      value.title.length < 1 || [...value.title].length > 256 ||
      !isObject(value.head) || typeof value.head.sha !== 'string' || !sha.test(value.head.sha) ||
      !isObject(value.base) || typeof value.base.sha !== 'string' || !sha.test(value.base.sha) ||
      !isObject(value.base.repo) || typeof value.base.repo.full_name !== 'string' ||
      value.base.repo.full_name.toLowerCase() !== repository.toLowerCase()) {
    throw new ExtensionError('INVALID_OUTPUT', 'GitHub returned unexpected pull request metadata.');
  }
  return { title: value.title, headSha: value.head.sha, baseSha: value.base.sha };
}

const extension: ExtensionModule = {
  activate({ tools }) {
    tools.register('yokai.github.pull-request', async (input, { getAuthenticatedJson, getAuthenticatedText }) => {
      if (!isObject(input) || typeof input.owner !== 'string' || typeof input.repo !== 'string' || typeof input.number !== 'number') {
        throw new ExtensionError('INVALID_INPUT', 'Enter a GitHub owner, repository, and pull request number.');
      }
      const { owner, repo, number } = input;
      const repository = `${owner}/${repo}`;
      const before = pullRequest(await getAuthenticatedJson(), number, repository);
      const diff = await getAuthenticatedText();
      if (diff && !diff.startsWith('diff --git ')) {
        throw new ExtensionError('INVALID_OUTPUT', 'GitHub did not return a unified diff.');
      }
      const after = pullRequest(await getAuthenticatedJson(), number, repository);
      if (before.headSha !== after.headSha || before.baseSha !== after.baseSha) {
        throw new ExtensionError('BUSY', 'The pull request changed while loading. Run the tool again.');
      }
      return { repository, number, title: after.title, headSha: after.headSha, diff };
    });
  },
};

export = extension;
