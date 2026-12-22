import type { ExtensionModule } from '@yokai/sdk';
import { acts } from './act';
import { reviews } from './review';
import { screen } from './screens';
import type { Place } from './screens';

const view = 'yokai.gitlab.requests';

const extension: ExtensionModule = {
  activate({ views, agents }) {
    const review = reviews(agents, () => views.refresh(view));
    const act = acts();
    /** Where the person is, in each project. */
    const places = new Map<string, Place>();
    const place = (folder = '') => places.get(folder) ?? { whose: 'review', tab: 'overview' };
    views.register(view, {
      render: async ({ folder, signal }) => ({ blocks: await screen(folder, place(folder), signal, review, act) }),
      action: async ({ id, args, values, selected }, { folder = '' }) => {
        const now = place(folder);
        // Anything else is Refresh: the view renders again after every action.
        if (id === 'open' && typeof args === 'number') places.set(folder, { whose: now.whose, tab: 'overview', open: args });
        if (id === 'back') places.set(folder, { whose: now.whose, tab: 'overview' });
        if (id === 'whose') places.set(folder, { ...now, whose: values.whose === 'yours' ? 'yours' : 'review' });
        if (id === 'tab') places.set(folder, { ...now, tab: values.tab === 'changes' || values.tab === 'comments' || values.tab === 'review'
          ? values.tab : 'overview' });
        if (id === 'file' && typeof args === 'string') places.set(folder, { ...now, file: now.file === args ? undefined : args });
        if (!now.open) return {};
        if (id === 'post' || id === 'approve' || id === 'unapprove') return act.action(folder, now.open, id, args, values);
        return review.action(folder, now.open, id, args, values, selected);
      },
    });
  },
};

export = extension;
