import type { ExtensionModule } from '@yokai/sdk';
import { acts } from './act';
import { creating } from './create';
import { reviews } from './review';
import { screen } from './screens';
import type { Place } from './screens';

const view = 'yokai.gitlab.requests';

const extension: ExtensionModule = {
  activate({ views, agents }) {
    const review = reviews(agents, () => views.refresh(view));
    const act = acts(() => views.refresh(view));
    /** Where the person is, in each project. */
    const places = new Map<string, Place>();
    const place = (folder = '') => places.get(folder) ?? { whose: 'review', tab: 'overview' };
    const create = creating(agents, () => views.refresh(view), (folder, branch, iid) => {
      // Someone who has left the form is not pulled away from what they are reading.
      if (place(folder).create === branch) places.set(folder, { whose: 'yours', tab: 'overview', open: iid, created: iid });
    });
    views.register(view, {
      render: async ({ folder, signal }) => ({ blocks: await screen(folder, place(folder), signal, review, act, create) }),
      action: async ({ id, args, values, selected }, { folder = '', signal }) => {
        const now = place(folder);
        if (now.open) act.keep(folder, now.open, values);
        if (now.create) {
          const { leave, ...result } = create.action(folder, now.create, id, values);
          if (leave) places.set(folder, { whose: now.whose, tab: 'overview' });
          return result;
        }
        if (id === 'create') {
          const branch = await create.open(folder, signal);
          if (branch) places.set(folder, { ...now, create: branch });
          return branch ? {} : { message: 'There is no branch to create a request from.' };
        }
        // Anything else is Refresh: the view renders again after every action.
        if (id === 'open' && typeof args === 'number') places.set(folder, { whose: now.whose, tab: 'overview', open: args });
        if (id === 'back') places.set(folder, { whose: now.whose, tab: 'overview' });
        if (id === 'whose') places.set(folder, { ...now, whose: values.whose === 'yours' ? 'yours' : 'review' });
        if (id === 'tab') places.set(folder, { ...now, tab: values.tab === 'changes' || values.tab === 'comments' || values.tab === 'review'
          ? values.tab : 'overview' });
        if (id === 'file' && typeof args === 'string') places.set(folder, { ...now, file: now.file === args ? undefined : args });
        if (!now.open) return {};
        if (id === 'post' || id === 'approve' || id === 'unapprove') return act.action(folder, now.open, id, args, values, signal);
        return review.action(folder, now.open, id, args, values, selected);
      },
    });
  },
};

export = extension;
