import { ExtensionError } from '@yokai/sdk';
import type { ExtensionModule } from '@yokai/sdk';
import { descriptionText, isObject } from './description';

const extension: ExtensionModule = {
  activate({ tools }) {
    tools.register('yokai.jira.issue', async (_input, { getAuthenticatedJson }) => {
      const issue = await getAuthenticatedJson();
      if (!isObject(issue) || typeof issue.key !== 'string' ||
          !/^[A-Za-z][A-Za-z0-9_]{0,38}-[1-9][0-9]{0,15}$/.test(issue.key) ||
          !isObject(issue.fields) || typeof issue.fields.summary !== 'string' || !issue.fields.summary.trim() ||
          !isObject(issue.fields.status) || typeof issue.fields.status.name !== 'string' || !issue.fields.status.name.trim()) {
        throw new ExtensionError('INVALID_OUTPUT', 'Jira returned unexpected issue metadata.');
      }
      const { summary, description } = issue.fields;
      return { key: issue.key, summary, status: issue.fields.status.name, description: descriptionText(description) };
    });
  },
};

export = extension;
