# SPDX-FileCopyrightText: 2026 Kilovista contributors
# SPDX-License-Identifier: Apache-2.0

# The output is the same on every platform, so build it without emulation.
FROM --platform=$BUILDPLATFORM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build

WORKDIR /workspace
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/package.json
COPY tools/quality/install-git-hooks.mjs tools/quality/install-git-hooks.mjs
RUN pnpm install --frozen-lockfile
COPY apps/web/index.html apps/web/tsconfig.json apps/web/vite.config.ts apps/web/
COPY validation/cases/campaign/1.0.0/economy.json validation/cases/campaign/1.0.0/
COPY apps/web/src apps/web/src
COPY apps/web/public apps/web/public
RUN pnpm --filter @kilovista/web build

FROM nginx:alpine@sha256:25a0ee122bb000ec1286aa01f6dd34c8e01fb1a2c730e723398c513093cdc2c8

LABEL org.opencontainers.image.licenses="Apache-2.0"

COPY LICENSE THIRD-PARTY-NOTICES.md /usr/share/licenses/kilovista/
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/apps/web/dist /usr/share/nginx/html
# Keep the BusyBox health probe and shell on a patched Alpine 3.24 revision.
RUN apk add --no-cache --upgrade 'busybox>=1.37.0-r35' 'busybox-binsh>=1.37.0-r35' \
        'ssl_client>=1.37.0-r35' \
    && sed -i -E -e '/^user /d' \
    -e 's#^pid[[:space:]]+/run/nginx.pid;#pid /tmp/nginx.pid;#' /etc/nginx/nginx.conf \
    && chown -R nginx:nginx /var/cache/nginx /var/log/nginx /var/run /usr/share/nginx/html
USER nginx
EXPOSE 8080
