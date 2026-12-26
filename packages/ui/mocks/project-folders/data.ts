export interface File { path: string; status: 'M' | 'A'; start: number; lines: string }
export interface Folder { id: string; name: string; parent: string; branch?: string; ahead: number; files: File[];
  /** In a worktree: the branch it started from, and what happens on merging back. */
  base?: string; clash?: string; blocked?: string; merged?: boolean }

const identify = (folder: Omit<Folder, 'id'>): Folder => ({ ...folder, id: `${folder.parent}/${folder.name}` });

/** The first folder is the primary one. One without a branch has no Git. Two are both called web. */
const listed: Omit<Folder, 'id'>[] = [
  { name: 'api', parent: 'storefront', branch: 'main', ahead: 0, files: [
    { path: 'src/routes/checkout.ts', status: 'M', start: 18, lines: ` export async function checkout(cart: Cart) {
-  const total = sum(cart.items);
+  const total = sum(cart.items) - discount(cart);
   return createOrder({ ...cart, total });
 }` },
    { path: 'src/discount.ts', status: 'A', start: 1, lines: `+export function discount({ code, items }: Cart) {
+  return code === 'WELCOME' ? sum(items) * 0.1 : 0;
+}` }] },
  { name: 'web', parent: 'storefront', branch: 'feat/checkout', ahead: 0, files: [
    { path: 'src/pages/cart.tsx', status: 'M', start: 42, lines: `   <Total value={cart.total} />
+  <DiscountField onApply={applyCode} />
   <Button onClick={pay}>Pay</Button>` }] },
  { name: 'web', parent: 'admin', branch: 'main', ahead: 1, files: [] },
  { name: 'design-notes', parent: 'Documents', ahead: 0, files: [] },
];
export const folders = listed.map(identify);

const extra = ['payments', 'search', 'emails', 'back-office', 'mobile', 'analytics', 'shared-types', 'e2e-tests'];
export const manyFolders: Folder[] = [...folders, ...extra.map((name) => ({ name, parent: 'storefront', branch: 'main', ahead: 0, files: [] })).map(identify)];
export const branches = ['main', 'feat/checkout', 'fix/tax-rounding', 'release/12'];

export interface Project { id: string; name: string; recent?: boolean; folders: Folder[] }
const one = (name: string, parent: string, branch?: string): Folder[] => [identify({ name, parent, branch, ahead: 0, files: [] })];
/** Two are both called billing. */
export const projects: Project[] = [
  { id: 'storefront', name: 'storefront', recent: true, folders },
  { id: 'yokai', name: 'yokai', recent: true, folders: one('yokai', 'Repositories', 'main') },
  { id: 'billing-acme', name: 'billing', recent: true, folders: one('billing', 'acme', 'fix/tax-rounding') },
  { id: 'billing-old', name: 'billing', folders: one('billing', 'archive', 'main') },
  { id: 'design-system', name: 'design-system', folders: [...one('tokens', 'design', 'main'), ...one('components', 'design', 'main')] },
  { id: 'docs-site', name: 'docs-site', folders: one('docs-site', 'Repositories', 'main') },
  { id: 'notes', name: 'notes', folders: one('notes', 'Documents') },
];

export const worktreeName = 'discount-codes';
/** The copies of a thread's own, each on one new branch: one still to commit, one that conflicts and one that has to wait. */
export const worktreeFolders: Folder[] = folders.map((folder) => {
  if (!folder.branch) return folder;
  const copy = { ...folder, branch: `yokai/${worktreeName}`, base: folder.branch };
  if (folder.name === 'api') return { ...copy, ahead: 0, files: folder.files.slice(-1) };
  return folder.parent === 'storefront' ? { ...copy, ahead: 2, files: [], clash: 'cart.tsx' }
    : { ...copy, ahead: 1, files: [], blocked: 'users.tsx has uncommitted changes in your original folder. Commit or stash them first.' };
});
