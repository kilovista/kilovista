# SPDX-FileCopyrightText: 2026 Kilovista contributors
# SPDX-License-Identifier: Apache-2.0

# The output is the same on every platform, so build it without emulation.
FROM --platform=$BUILDPLATFORM node:24-alpine@sha256:ebfe2f90462722a7a4de65e91990e97fe0d401c70e0e762c5b53302f905ec1c1 AS build

WORKDIR /workspace
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/package.json
COPY tools/quality/install-git-hooks.mjs tools/quality/install-git-hooks.mjs
RUN pnpm install --frozen-lockfile
COPY apps/web/index.html apps/web/tsconfig.json apps/web/vite.config.ts apps/web/
COPY apps/web/src apps/web/src
COPY apps/web/public apps/web/public
RUN pnpm --filter @kilovista/web build

FROM nginx:alpine@sha256:62ff2089abf5a9ed33bd232895bef5e22f7bb4b200675cec49a5ebc48e3d4ac8

LABEL org.opencontainers.image.licenses="Apache-2.0"

COPY LICENSE THIRD-PARTY-NOTICES.md /usr/share/licenses/kilovista/
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/apps/web/dist /usr/share/nginx/html
RUN sed -i -E -e '/^user /d' \
    -e 's#^pid[[:space:]]+/run/nginx.pid;#pid /tmp/nginx.pid;#' /etc/nginx/nginx.conf \
    && chown -R nginx:nginx /var/cache/nginx /var/log/nginx /var/run /usr/share/nginx/html
USER nginx
EXPOSE 8080
