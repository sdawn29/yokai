import assert from 'node:assert/strict';
import { test } from 'node:test';
import { turnPatches } from '@yokai/workbench-contract';

test('preserves hunk coordinates and counts changes across files without counting headers', () => {
  const files = turnPatches(`diff --git a/example file b/example file
--- a/example file
+++ b/example file
@@ -3,2 +3,2 @@
 same
--- old
+++ new
@@ -42 +42,2 @@ function
-old
+new
+more
\\ No newline at end of file
--- /dev/null
+++ b/added
@@ -0,0 +1 @@
+hello
--- a/deleted
+++ /dev/null
@@ -1 +0,0 @@
-goodbye`)!;
  assert.deepEqual(files.map(({ path, status, added, removed }) => [path, status, added, removed]),
    [['example file', 'M', 3, 2], ['added', 'A', 1, 0], ['deleted', 'D', 0, 1]]);
  assert.equal(files[0]!.hunks[1]!.lines[2]!.next, 43);
});

test('reverts clear the patch while incomplete or unsupported snapshots fall back to tool edits', () => {
  assert.deepEqual(turnPatches(''), []);
  for (const value of [null, undefined, 'garbage', '--- a/a\n+++ b/a\n@@ -1 +1 @@\n-before']) {
    assert.equal(turnPatches(value), undefined);
  }
});

test('keeps empty files, renames and binary changes alongside text edits', () => {
  const files = turnPatches(`diff --git a/empty b/empty
new file mode 100644
index 0000000..e69de29
diff --git a/x b/y
similarity index 100%
rename from x
rename to y
diff --git a/icon.png b/icon.png
Binary files a/icon.png and b/icon.png differ`);
  assert.deepEqual(files?.map(({ path, status }) => [path, status]), [['empty', 'A'], ['y', 'M'], ['icon.png', 'M']]);
});
