# SPDX-FileCopyrightText: 2026 Kilovista contributors
# SPDX-License-Identifier: Apache-2.0

# The output is the same on every platform, so build it without emulation.
FROM --platform=$BUILDPLATFORM eclipse-temurin:25-jdk-alpine@sha256:22edbb1021420ae6e248519d1af07577742314d67d4c60fcbb2e285b7e47fa78 AS build

WORKDIR /workspace
COPY gradle gradle
COPY gradlew build.gradle.kts gradle.properties settings.gradle.kts ./
COPY apps/server/application/build.gradle.kts \
    apps/server/application/gradle.lockfile apps/server/application/
COPY apps/server/messaging/build.gradle.kts \
    apps/server/messaging/gradle.lockfile apps/server/messaging/
COPY apps/server/engine/build.gradle.kts \
    apps/server/engine/gradle.lockfile apps/server/engine/
COPY apps/server/worker/build.gradle.kts \
    apps/server/worker/gradle.lockfile apps/server/worker/
COPY apps/server/application/src/main apps/server/application/src/main
COPY apps/server/messaging/src/main apps/server/messaging/src/main
COPY apps/server/engine/src/main apps/server/engine/src/main
COPY apps/server/worker/src/main apps/server/worker/src/main
RUN ./gradlew :apps:server:application:bootJar :apps:server:worker:bootJar --no-daemon

FROM eclipse-temurin:25-jre-alpine@sha256:69c2a26e9894016e274c880fa542956d005b3755f84db765145185e87405bd89 AS runtime

LABEL org.opencontainers.image.licenses="Apache-2.0"

# The pinned Alpine 3.24 JRE predates these fixes. Accept signed maintenance revisions.
RUN apk add --no-cache --upgrade 'busybox>=1.37.0-r35' 'busybox-binsh>=1.37.0-r35' \
        'ssl_client>=1.37.0-r35' 'libcrypto3>=3.5.10-r0' 'libssl3>=3.5.10-r0' 'openssl>=3.5.10-r0' \
    && addgroup -S kilovista \
    && adduser -S kilovista -G kilovista
WORKDIR /app
COPY --chown=kilovista:kilovista LICENSE THIRD-PARTY-NOTICES.md \
    /usr/share/licenses/kilovista/
USER kilovista
ENTRYPOINT ["java", "-jar", "/app/kilovista.jar"]

FROM runtime AS worker
COPY --from=build --chown=kilovista:kilovista \
    /workspace/apps/server/worker/build/libs/worker-*.jar kilovista.jar

FROM runtime AS server
COPY --from=build --chown=kilovista:kilovista \
    /workspace/apps/server/application/build/libs/application-*.jar kilovista.jar
EXPOSE 8080
