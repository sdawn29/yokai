# Branches and releases

| Branch | Holds | Changes by |
|---|---|---|
| A feature branch, such as `feature/undo` | One change | Commits |
| `dev` | Finished features being tested together. **Yokai Nightly** is built from it | Pull requests from feature branches |
| `main` | What has been released. **Yokai** is built from it | A pull request from `dev`, and nothing else |

## Work on a feature

1. Branch from `dev`:

   ```bash
   git switch dev && git pull && git switch -c feature/name
   ```

2. Push the branch and open a pull request to `dev`, not `main`.
3. **Checks** runs lint, types and unit tests. Merge once it passes.

After the merge the checks run again on `dev`, with an unsigned build of the app, since two features can each work and break together.

## Nightly builds

At 02:00 in India, **Nightly** builds `dev` as **Yokai Nightly**, signs and notarizes it, and publishes it as a pre-release. It skips a night when `dev` did not change, and fails when its checks did not pass. To build one now, choose **Run workflow** on the workflow's page, on `dev`.

Yokai Nightly is an app of its own beside Yokai, with its own icon, threads, settings, command, background service and remote access port, so a bug in it does not reach your real threads. Agents, their sign-ins and your projects are the same for both.

- **Version:** the one after the last in `apps/desktop/package.json`, with the time it was built in UTC, such as `0.1.1-nightly.202612300230`. Nobody has to raise it.
- **Old ones:** the last seven are kept. The workflow deletes earlier ones with their tags.
- **On your own Mac:** `pnpm package --nightly`, with `--notarize` if you like.

GitHub runs a schedule only from the default branch, so `dev` has to stay that. It also stops the schedule of a public repository after 60 days without activity, until you turn the workflow on again.

## Make a release

1. Use Yokai Nightly for a few days, taking only fixes into `dev`. Run the Electron tests with `pnpm test:desktop` too. They are not part of the checks.
2. Raise `version` in `apps/desktop/package.json`, through a feature branch like any change.
3. Open a pull request from `dev` to `main`. **Ready for main** refuses any other branch, and a version that is already released.
4. Merge it with **Create a merge commit**. Squashing or rebasing would make the two branches drift apart. Do not delete `dev`.
5. **Release** then signs, notarizes and leaves a **draft** release. Nobody sees it until you open it under **Releases**, try the disk image and choose **Publish release**, which also makes the tag.

**Release** does nothing for a commit that did not come from merging `dev`, whose checks did not pass, or that holds something `dev` does not. If a run fails for a passing reason, choose **Re-run failed jobs**. If the fix needs a change, make it on `dev` and merge again.

## How the branches are protected

GitHub takes changes to `main` and `dev` only from pull requests with passing checks. Nobody can push to them, force push or delete them, administrators included. `main` also takes only merge commits. The rules are in `.github/main-ruleset.json` and `.github/dev-ruleset.json`, and on GitHub under **Settings → Rules → Rulesets**. Changing a file does not change the rules there.

To be stopped before a push leaves your computer, turn on this hook once in each clone:

```bash
git config core.hooksPath .githooks
```

## Set it up once

Signing needs five secrets, in two places: under the repository's **Settings → Environments**, add them to **release** for Yokai and to **nightly** for Yokai Nightly, as **environment secrets**. The certificate is the same in both. Do not add them as repository secrets, which every branch can use. The checks need none:

| Secret | Holds |
|---|---|
| `MACOS_CERTIFICATE` | The **Developer ID Application** certificate with its private key, as Base64 text |
| `MACOS_CERTIFICATE_PASSWORD` | The password chosen when exporting it |
| `APPLE_API_KEY` | The whole text of the `.p8` key file |
| `APPLE_API_KEY_ID` | The key's ID |
| `APPLE_API_ISSUER` | The issuer ID shown above the list of keys |

**The certificate.** In Keychain Access, under **My Certificates**, select **Developer ID Application**, choose **Export**, save a `.p12` file and give it a strong password. This copies it as text, to paste into the secret:

```bash
base64 -i certificate.p12 | pbcopy
```

**The Apple key.** In App Store Connect, open **Users and Access → Integrations → App Store Connect API**, and make a team key with the **Developer** role. Its file can be downloaded once.

Delete both files afterwards, or keep them in a password manager.

## The certificate expires

The one in use since May 2026 ends on February 1, 2027, together with the Apple authority that issued it. Copies signed before then keep opening. Make the next certificate with Apple's **G2 Sub-CA** and replace the first two secrets.

## Who can use the secrets

Only a workflow running on `main` gets those in `release`, and only one on `dev` those in `nightly`. A feature branch or a pull request cannot read them, even with a changed workflow. Whatever is merged into `dev` is signed that night, and a pull request needs no approval, so give write access only to people you trust with your signature. If a secret may have leaked, revoke the key in App Store Connect and the certificate with Apple.

The workflow limits the rest: the certificate is loaded only after the checks passed and the packages are installed, and the actions it uses are pinned to a commit.

## By hand

`pnpm package --notarize` does the same build on your own Mac. See [Package the app](development.md#package-the-app).
