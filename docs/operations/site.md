# Download page

`apps/site` is the public website where people download Yokai. It is one static page with no server, cookies or analytics.

## Build it

```bash
pnpm build:site
```

The files are in `apps/site/dist` and work on any static host. For a host that serves the site from a folder, name the folder:

```bash
pnpm build:site --base /yokai/
```

To look at the result:

```bash
pnpm --filter @yokai/site preview
```

While changing the page, `pnpm --filter @yokai/site dev` reloads it as you save, without a version. `pnpm build` leaves the site out, so packaging the app does not depend on it.

## Host it on Dokploy

[Dokploy](https://docs.dokploy.com) builds `apps/site/Dockerfile` on the server and serves the files with nginx on port 80. It deploys what is on `main`.

1. In Dokploy, open **Settings → Git**, add **GitHub** and give the app access to this repository.
2. Create an **Application**. Under **Settings → Source**, choose this repository and the branch `main`, with the trigger **On Push** and these **Watch Paths**, so that other changes do not deploy the site:

   ```text
   apps/site/**
   packages/ui/src/**
   pnpm-lock.yaml
   ```

3. Under **Settings → Build**, choose **Dockerfile**, with the file `apps/site/Dockerfile` and the context path `.`.
4. Add your domain with container port `80`, HTTPS on and a Let's Encrypt certificate. The domain's DNS must already point to the server.
5. Choose **Deploy**.

If a build fails, the page already online stays.

### Deploy again after a release

The **Site** workflow asks Dokploy to deploy when a release is published. It does nothing until it is set up:

1. In Dokploy, make an API token in your profile settings. It can do whatever your Dokploy account can, so keep it only in the next step's secret.
2. On GitHub, under **Settings → Environments**, make an environment named `site`. Under **Deployment branches and tags**, allow only the tag pattern `v*`, and add the token as the environment secret `DOKPLOY_TOKEN`. Do not make it a repository secret, which every branch can use.
3. Under **Settings → Secrets and variables → Actions → Variables**, add the repository variables `DOKPLOY_URL`, such as `https://dokploy.example.com`, and `DOKPLOY_APPLICATION_ID`, which is in the address of the application's page in Dokploy.

Dokploy's own **On Tag** trigger is not used: a tag only makes a draft, so it would deploy before the release can be downloaded.

### Try the container

```bash
docker build -f apps/site/Dockerfile -t yokai-site .
```

```bash
docker run --rm -p 8080:80 yokai-site
```

## The version it offers

The build asks GitHub for the newest published release and writes its version, size and disk image into the page. Drafts and prereleases do not count. **The site must be built again after a release is published**, or it keeps offering the older one. The workflow above does that on Dokploy.

In the container, Docker reads GitHub's answer itself on every build, as a cached step would keep the older version, and the build stops if it cannot. Elsewhere, if GitHub cannot be reached, or the release has no disk image named `Yokai-<version>-arm64.dmg`, the build warns, and the button leads to the releases page instead. Read the last line of the build before publishing: it says which version the page is for.

`--release file.json` reads GitHub's answer from a file, for a build without a network. The container and the tests use it.

## What is in it

- The page is drawn to HTML by the build, so it can be read and downloaded from without its script. The script adds the moving eyes and the choice of pictures.
- It follows the system's dark or light mode.
- A visitor on something other than a Mac is told that Yokai opens only on one.
- The colors and the button come from `@yokai/ui`. It imports `@yokai/ui/button`, because the package's main entry brings every file icon with it.

The design is A in `docs/mocks/marketing-site.html`. Headings use Outfit, the font of the wordmark, and its license is in `public/licenses`.

## Keep it true

What the page says about Yokai must match the [user guide](../user/README.md). Change both together when access levels, supported agents, requirements or updating change.

The pictures in `apps/site/src/assets` are real windows of the app with sample data, in dark and light, 2040 × 1275 px. Take them again when the interface changes visibly. `page.tsx` shows parts of them by position, so keep the same window size and layout.
