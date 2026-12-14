import { useNavigate } from '@tanstack/react-router';
import { paths } from '../config/constants';
import { useSessionPreview } from '../features/sessions/preview-state';
import { useShortcut, useShortcutDispatcher } from '../features/shortcuts';
import { useLayout } from './layout-state';

/** Listens for every shortcut and offers the actions that work from any page. */
export function AppShortcuts() {
  const navigate = useNavigate();
  const setCommandOpen = useLayout((state) => state.setCommandOpen);
  const lastHome = useSessionPreview((state) => state.lastHome);
  useShortcutDispatcher();
  useShortcut('app.search', () => setCommandOpen(true));
  useShortcut('app.settings', () => { void navigate({ to: paths.settings }); });
  useShortcut('app.shortcuts', () => { void navigate({ to: paths.settings, search: { panel: 'shortcuts' } }); });
  useShortcut('nav.home', () => { void navigate({ to: paths.home, search: lastHome ?? {} }); });
  useShortcut('nav.extensions', () => { void navigate({ to: paths.extensions }); });
  useShortcut('nav.tools', () => { void navigate({ to: paths.tools }); });
  // Home's sidebar knows the project being read, so its own handler wins there.
  useShortcut('thread.new', () => { void navigate({ to: paths.home, search: { session: 'new' } }); }, { fallback: true });
  return null;
}
