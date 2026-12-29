/** Limits on what crosses a process boundary, checked before a schema reads it. */
export function fitsJsonBudget(value: unknown, maxBytes = 65_536): boolean {
  // Check size and depth before recursive schema parsing. Reject cycles and exotic values.
  const pending = [{ value, depth: 0 }];
  let size = 0;
  while (pending.length > 0) {
    const node = pending.pop();
    if (!node || node.depth > 32) return false;
    const { value, depth } = node;
    size += 4;
    if (typeof value === 'string') size += Buffer.byteLength(value);
    else if (typeof value === 'number') {
      if (!Number.isFinite(value)) return false;
      size += 24;
    } else if (value !== null && typeof value === 'object') {
      const prototype: unknown = Object.getPrototypeOf(value);
      if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) return false;
      const entries = Object.entries(value);
      if (entries.length * 4 > maxBytes - size) return false;
      for (const [key, child] of entries) {
        size += Buffer.byteLength(key);
        pending.push({ value: child, depth: depth + 1 });
      }
    } else if (value !== null && typeof value !== 'boolean') return false;
    if (size > maxBytes) return false;
  }
  return true;
}
