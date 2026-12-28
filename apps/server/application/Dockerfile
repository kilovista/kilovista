# SPDX-FileCopyrightText: 2026 Kilovista contributors
# SPDX-License-Identifier: Apache-2.0

# The output is the same on every platform, so build it without emulation.
FROM --platform=$BUILDPLATFORM eclipse-temurin:25-jdk-alpine@sha256:541729c21f9308a68cebbe5a0627e4cd465dfe8980fc03bac0b2feaee57daafd AS build

WORKDIR /workspace
COPY gradle gradle
COPY gradlew build.gradle.kts gradle.properties settings.gradle.kts ./
COPY apps/server/application/build.gradle.kts \
    apps/server/application/gradle.lockfile apps/server/application/
COPY apps/server/engine/build.gradle.kts \
    apps/server/engine/gradle.lockfile apps/server/engine/
COPY apps/server/worker/build.gradle.kts \
    apps/server/worker/gradle.lockfile apps/server/worker/
COPY apps/server/application/src/main apps/server/application/src/main
COPY apps/server/engine/src/main apps/server/engine/src/main
COPY apps/server/worker/src/main apps/server/worker/src/main
RUN ./gradlew :apps:server:application:bootJar :apps:server:worker:bootJar --no-daemon

FROM eclipse-temurin:25-jre-alpine@sha256:2ca9adf44f5c29d28ecd26cf92d75cc0c66b7f32bfd839a4439e363a8b428af8 AS runtime

LABEL org.opencontainers.image.licenses="Apache-2.0"

RUN addgroup -S kilovista \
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
