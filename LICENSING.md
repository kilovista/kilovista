<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC-BY-4.0
-->

# Licensing

Kilovista uses separate licenses for software, documentation and data.

| Material | License |
| --- | --- |
| Source code, tests, schemas, build files and developer tools | Apache License 2.0 |
| Documentation, diagrams and screenshots | CC BY 4.0 |
| Synthetic data and reference files under `validation/cases/` | CC0 1.0 |

The root [`LICENSE`](LICENSE) contains the Apache License 2.0 text. Canonical
texts for every license used by the repository are stored in [`LICENSES/`](LICENSES/).

## Scope

Apache 2.0 applies to application and engine code, frontend code, test code,
JSON Schemas, build configuration, CI configuration and repository tools.

CC BY 4.0 applies to Markdown outside `validation/cases/` and to `docs/`.

CC0 1.0 applies to files under `validation/cases/`.
Test harnesses and schemas outside those data directories remain under Apache 2.0.

Third-party material keeps its copyright and license. An imported
fixture, model or data set must record its source, version, allowed use, local
changes and license. Do not apply a Kilovista license to material when its
license does not permit that treatment.

The container images carry the notices of the libraries they contain in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md), and the web app serves `/licenses.txt`.

## SPDX metadata

Commentable files carry `SPDX-FileCopyrightText` and
`SPDX-License-Identifier` headers. `REUSE.toml` covers generated files, binary
files, JSON and other formats where an inline comment would be invalid or
unstable. The layout follows the REUSE 3.3 specification.

Run `pnpm check:licenses` after adding or moving files.
Use `pnpm licenses:sync` after changing the central
rules in `tools/quality/license-policy.mjs`.

## Rival dependencies

The Gradle lockfiles pin Spring Boot Kafka, Spring Kafka, Spring Messaging,
Spring Modulith JDBC and Kafka events, jMolecules, Kafka clients, lz4-java
and snappy-java (Apache-2.0), zstd-jni (BSD-2-Clause), jcl-over-slf4j
(Apache-2.0) and ArchUnit (Apache-2.0 with bundled BSD code).
Testcontainers Kafka uses MIT. The optional broker runs Apache Kafka
(Apache-2.0).

The engine's development-only JMH 1.37 source set uses jmh-core and
jmh-generator-annprocess (GPL-2.0-only WITH Classpath-exception-2.0),
jopt-simple (MIT) and Commons Math (Apache-2.0). The engine, server and worker
runtime classpaths exclude these benchmark dependencies.

The offline tuning source set uses DuckDB JDBC 2.0.1.0 (MIT) with built-in
Parquet support. Neither application image includes the driver.
