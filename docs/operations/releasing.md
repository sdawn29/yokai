# Branches and releases

| Branch | Holds | Changes by |
|---|---|---|
| A feature branch, such as `feature/undo` | One change | Commits |
| `beta` | Finished features being tested together | Pull requests from feature branches |
| `main` | What has been released | A pull request from `beta`, and nothing else |

## Work on a feature

1. Branch from `beta`:

   ```bash
   git switch beta && git pull && git switch -c feature/name
   ```

2. Push the branch and open a pull request to `beta`, not `main`.
3. **Checks** runs lint, types and unit tests. Merge once it passes.

After the merge the checks run again on `beta`, with an unsigned build of the app, since two features can each work and break together.

## Make a release

1. On `beta`, try the app and run the Electron tests with `pnpm test:desktop`. They are not part of the checks.
2. Raise `version` in `apps/desktop/package.json`, through a feature branch like any change.
3. Open a pull request from `beta` to `main`. **Ready for main** refuses any other branch, and a version that is already released.
4. Merge it with **Create a merge commit**. Squashing or rebasing would make the two branches drift apart. Do not delete `beta`.
5. **Release** then signs, notarizes and leaves a **draft** release. Nobody sees it until you open it under **Releases**, try the disk image and choose **Publish release**, which also makes the tag.

**Release** does nothing for a commit that did not come from merging `beta`, whose checks did not pass, or that holds something `beta` does not. If a run fails for a passing reason, choose **Re-run failed jobs**. If the fix needs a change, make it on `beta` and merge again.

## Protect main

GitHub protects branches of a private repository only on a paid plan. Until then nothing on GitHub stops a direct push to `main`; such a push is not released. This hook stops an accidental one, once turned on in each clone:

```bash
git config core.hooksPath .githooks
```

After upgrading to GitHub Pro, or making the repository public, turn on the real rules once:

```bash
gh api repos/sdawn29/yokai/rulesets --method POST --input .github/main-ruleset.json
```

They apply to administrators too: only pull requests with passing checks, merge commits, no force push and no deletion.

## Set it up once

Releasing needs five secrets, under the repository's **Settings → Secrets and variables → Actions**. The checks need none:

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

Anyone who can push to the repository can change the workflow, and so could sign software as you. GitHub offers required approval for a private repository only on its Enterprise plan. Give write access only to people you trust with that. If a secret may have leaked, revoke the key in App Store Connect and the certificate with Apple.

The workflow limits the rest: the certificate is loaded only for a merge from `beta`, after its checks passed and the packages are installed, and the actions it uses are pinned to a commit.

## By hand

`pnpm package --notarize` does the same build on your own Mac. See [Package the app](development.md#package-the-app).
