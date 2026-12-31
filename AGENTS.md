<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC-BY-4.0
-->

# Repository guidelines

Read the [project goals for reviewers and agents](docs/development.md#project-goals-for-reviewers-and-agents).
See [setup](README.md) and [development](docs/development.md).

Keep the Java engine independent of Spring, HTTP, persistence and rendering.
Update the documentation when behavior changes.
Keep code, comments, documentation and fixtures in English. Update English
and Polish translation resources together for user-visible text.

Before committing code, run `pnpm check` and then `./gradlew check` in sequence.
After a visible change, run the [browser suite](docs/development.md#browser-and-api-tests)
on the disposable stack and refresh the [product images](docs/development.md#product-images).
Generate `apps/web/src/api/client.ts` with `pnpm generate:openapi`. Never edit it by hand.
For docs alone, run `git diff --check` and inspect changed local links.
Keep commits focused and follow Conventional Commits.

Use fixtures with known provenance. Keep credentials, personal readings and
local diagnostic captures out of the repository.

Check the line and byte growth of each tracked JSON file before committing.
Keep fixtures small and representative. Track the inputs of large results
and regenerate the output under `build/`.
