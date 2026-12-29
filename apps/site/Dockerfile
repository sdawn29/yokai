# The download page as a container, built from the repository root: docker build -f apps/site/Dockerfile .
FROM node:24-slim AS build
WORKDIR /yokai
RUN corepack enable
# Every manifest, as pnpm checks the lockfile against the whole workspace. Only the site's packages are installed.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/desktop/package.json apps/desktop/
COPY apps/site/package.json apps/site/
COPY apps/web/package.json apps/web/
COPY packages/ui/package.json packages/ui/
COPY packages/workbench-contract/package.json packages/workbench-contract/
RUN pnpm install --frozen-lockfile --filter "@yokai/site..."
COPY tsconfig.base.json ./
COPY packages/ui/src packages/ui/src
COPY apps/site apps/site
# Docker asks for this again on every build, so a new release is seen even when no file has changed.
# If it cannot be read the build stops, and the page already online stays.
ADD https://api.github.com/repos/sdawn29/yokai/releases/latest /release.json
RUN pnpm build:site --release /release.json

FROM nginx:1.30-alpine
COPY apps/site/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /yokai/apps/site/dist /usr/share/nginx/html
