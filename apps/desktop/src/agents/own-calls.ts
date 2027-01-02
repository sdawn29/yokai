import { browserTools } from './browser-tools';
import { devServerTools } from './dev-server-tools';
import { threadTools } from './thread-tools';

const names = [...browserTools, ...devServerTools, ...threadTools].map(({ name }) => name.replaceAll('_', '[ _]')).join('|');
/** How agents name a call to one of these: `yokai · browser_open`, `mcp__yokai__browser_open`, `yokai: browser_open`. */
const ownCall = new RegExp(`^(?:mcp__)?yokai(?:__| · |: |[./-])(?:${names})$`, 'i');

/** Whether an agent's own report of a call is of one of these tools, whose calls Yokai reports and asks about itself. */
export function namesOwnCall({ title, name }: { title?: string | null; name?: string | null }) {
  return [title, name].some((text) => Boolean(text && ownCall.test(text.trim())));
}
