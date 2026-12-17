import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatMention, plainMentions, splitMentions } from '@yokai/workbench-contract';

test('a mentioned file is written and read back the same way, and other links stay text', () => {
  for (const path of ['README.md', 'src/a file (1).ts', 'C:\\work\\notes.txt']) {
    const written = formatMention(path);
    assert.deepEqual(splitMentions(`See ${written} now`), ['See ', { name: path.split(/[\\/]/).at(-1), path }, ' now']);
  }
  assert.equal(formatMention('src/[id].ts'), 'src/[id].ts');
  const prose = 'Read [the guide](docs/guide.md) and [site.com](https://site.com) or @types/node';
  assert.deepEqual(splitMentions(prose), [prose]);
  assert.equal(plainMentions('Fix [a.ts](src/a.ts) today'), 'Fix a.ts today');
});
