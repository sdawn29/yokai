---
name: yokai-screenshot
description: Take screenshots of the Yokai desktop app or of a mock in docs/mocks, in a throwaway profile with sample data, at several sizes and in dark and light. Use whenever a Yokai UI change needs to be seen, checked against its mock, or shown to the user, and instead of writing a new Playwright or Electron launch script.
---

# Screenshot Yokai

Use `scripts/shot.mjs`. Do not write another launch script: this one uses the desktop tests' own launcher, so it has a temporary profile and fake agents.

```bash
pnpm build
node .agents/skills/yokai-screenshot/scripts/shot.mjs app --out <scratchpad>/shots
node .agents/skills/yokai-screenshot/scripts/shot.mjs mock composer-input --out <scratchpad>/shots --themes dark,light
```

- With no `--steps`, `app` takes Home and a finished thread; `mock` takes the page as it opens.
- `--sizes` defaults to `1440x900,760x900`. The app window cannot go below 720 px wide or past the screen; the file name has the real height. Mocks can, for example `390x844`.
- `--themes` is `dark`, `light` or both.
- It prints each file. Read the ones that matter. Keep them in the scratchpad, never in the repository.
- It warns when the source is newer than the build. Build again before trusting the picture.
- The phone client is a separate layout that a narrow desktop window never shows. See `apps/desktop/test/desktop/devices.test.ts`.

## Reach another screen

Write a small steps file in the scratchpad and pass `--steps`:

```js
export default async ({ page, shot, helpers }) => {
  await page.getByRole('link', { name: /^Add discount codes/ }).click();
  await helpers.sidePane(page).getByRole('button', { name: 'Changes', exact: true }).click();
  await shot('changes');
};
```

`shot(name)` captures every size. `helpers` (app only) is everything exported by `apps/desktop/test/desktop/workbench.ts`; `app` has `application`, `profile` and `relaunch`. Find role names in the tests beside it instead of guessing. After `relaunch`, use the page it returns, which `shot` does not follow.

The sample project is **Storefront**, a Git repository with one edited and one new file, and three finished threads. The threads use the mock agent. For other agents, approvals or questions, run the desktop test that covers them.

When a step fails, the script saves `failed-<theme>.png` and exits with 1. Look at it before changing the step.

## Rules

- Never screenshot `apps/web` in a browser. `AGENTS.md` allows only the Electron app.
- Never close or restart a Yokai the user has open. This runs beside it.
- Say what you saw. A picture that was not opened is not a check.
