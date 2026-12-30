# Branches and releases

`main` is the only lasting branch. Every change reaches it through a pull request, and a version tag on it makes a release.

## Work on a feature

1. Branch from `main`:

   ```bash
   git switch main && git pull && git switch -c feature/name
   ```

2. Push the branch and open a pull request.
3. **Checks** runs lint, types and unit tests. Merge once it passes. The pull request becomes one commit on `main`, named by its title, and its branch is deleted.

Anything on `main` may be in the next release, so leave unfinished work on its branch.

## Make a release

1. On an up to date `main`, run the Electron tests with `pnpm test:desktop`, and try the app with `pnpm package`. The checks do neither.
2. Tag it with the new version and push the tag:

   ```bash
   git tag v0.1.1 && git push origin v0.1.1
   ```

3. **Release** runs the checks on that commit, builds, signs and notarizes the app, and leaves a **draft** release with a disk image and a ZIP. An installed Yokai updates itself from the ZIP, so keep both, with their names.
4. Under **Releases**, download the disk image and try it, edit the notes and choose **Publish release**. Nobody sees the draft before that. Installed copies then offer the version and show its notes, without the checksum line and GitHub's credits and links.
5. Check that the [download page](site.md) offers the new version. The **Site** workflow has it built again, once that is set up.

The tag is the version. `version` in `apps/desktop/package.json` stays `0.0.0`, which is what a copy built without a tag calls itself.

The release stops for a tag that is not a version, or not on `main`. If a run fails for a passing reason, choose **Re-run failed jobs**. If the fix needs a change, merge it and tag the next version.

## What is protected

- **`main`** takes only pull requests with passing checks. Nobody can push to it, force push or delete it, administrators included.
- **Version tags** can be made, moved and deleted only by an administrator, since a tag signs and releases the app.

The rules are in `.github/main-ruleset.json` and `.github/tags-ruleset.json`, and on GitHub under **Settings → Rules → Rulesets**. Changing a file does not change the rules there.

To be stopped before a push to `main` leaves your computer, turn on this hook once in each clone:

```bash
git config core.hooksPath .githooks
```

## Set it up once

Releasing needs five secrets. Add them under the repository's **Settings → Environments → release**, as **environment secrets**. Do not add them as repository secrets, which every branch can use. The checks need none:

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

An installed Yokai accepts an update only from the same Apple developer team. A new certificate must belong to that team, or everyone has to download the app again by hand.

The one in use since May 2026 ends on February 1, 2027, together with the Apple authority that issued it. Copies signed before then keep opening. Make the next certificate with Apple's **G2 Sub-CA** and replace the first two secrets.

## Who can use the secrets

Only a workflow started by a `v` tag gets them, as the `release` environment allows nothing else, and only an administrator can make such a tag. A branch or a pull request cannot read them, even with a changed workflow. Merging needs no approval, so look at what is on `main` before you tag it. If a secret may have leaked, revoke the key in App Store Connect and the certificate with Apple.

The certificate is loaded only after the checks passed and the packages are installed, and the actions the workflow uses are pinned to a commit.

## By hand

`pnpm package --notarize --version 0.1.1` does the same build on your own Mac. See [Package the app](development.md#package-the-app).
