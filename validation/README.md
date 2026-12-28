<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC-BY-4.0
-->

# Riverside reference data

The [OpenAPI document](openapi/1.0.0/openapi.json) and
[progress event schema](schema/result/1.0.0/progress-event.schema.json) drive the web client.
Run `pnpm check:openapi` to verify generation and test the reset event.

The [PV evidence](cases/pv/1.0.0/README.md) holds solar angles, coefficients
and power examples with their sources. Run `./gradlew :apps:server:engine:test`
to compare the engine with them.
