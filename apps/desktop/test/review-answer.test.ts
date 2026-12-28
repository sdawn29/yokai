import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFindings, reviewPrompt } from '../src/agents/review-answer';

const finding = (level: string, title = 'A problem', file = 'src/a.ts') => ({ level, file, line: 3, title, comment: 'Why it matters.' });

test('a list is read bare, fenced, or with prose around it', () => {
  const list = JSON.stringify([finding('high')]);
  for (const answer of [list, `I looked.\n\`\`\`json\n${list}\n\`\`\`\nDone.`, `See [the file]. ${list} That is all.`]) {
    assert.deepEqual(readFindings(answer), [finding('high')]);
  }
  assert.deepEqual(readFindings('[]'), []);
});

test('an answer with no list fails', () => {
  for (const answer of ['Looks good to me.', '[1, 2]', '{"level":"high"}', '']) {
    assert.throws(() => readFindings(answer), { code: 'INVALID_OUTPUT' });
  }
});

test('the list is bounded, sorted and kept inside the repository', () => {
  const many = [...Array.from({ length: 40 }, () => finding('low')), finding('high', 't'.repeat(500))];
  const found = readFindings(JSON.stringify(many));
  assert.equal(found.length, 30);
  assert.equal(found[0]?.level, 'high');
  assert.equal(found[0]?.title.length, 200);
  const long = readFindings(JSON.stringify([{ ...finding('low'), comment: 'c'.repeat(5000) }]));
  assert.equal(long[0]?.comment.length, 2000);
  assert.equal(readFindings(JSON.stringify([{ ...finding('medium'), line: null }]))[0]?.line, undefined);
  // A line that is not one is left out, and the findings stay.
  for (const line of [0, -1, 1.5, '10-12']) assert.deepEqual(readFindings(JSON.stringify([{ ...finding('low'), line }, finding('low')])).map((item) => item.line), [undefined, 3]);
});

test('the prompt carries the request and says what can be read', () => {
  const prompt = reviewPrompt('Change !4: speed up', true);
  assert.match(prompt, /Change !4: speed up/);
  assert.match(prompt, /"level"/);
  assert.match(prompt, /read the files/i);
  assert.match(reviewPrompt('x', false), /only the text below/i);
});

test('a path into the copy is made relative, and no finding is dropped for its path', () => {
  const root = '/private/var/folders/x/yokai-review-abc/code';
  const answer = JSON.stringify([finding('high', 'a', `${root}/src/a.ts`), finding('high', 'b', '/var/folders/x/yokai-review-abc/code/b.ts'),
    finding('low', 'c', '/etc/passwd'), finding('low', 'd', '../../secret')]);
  assert.deepEqual(readFindings(answer, root).map(({ file, line }) => [file, line]),
    [['src/a.ts', 3], ['b.ts', 3], ['passwd', undefined], ['secret', undefined]]);
});
