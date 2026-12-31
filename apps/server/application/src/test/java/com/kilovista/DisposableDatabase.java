// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista;

import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/** Disposable PostgreSQL instances use the same release as the local stack. */
public final class DisposableDatabase {
  private DisposableDatabase() {}

  public static PostgreSQLContainer postgres() {
    return new PostgreSQLContainer(
        DockerImageName.parse(
                "postgres:18-alpine@sha256:"
                    + "8b91ad9fee480dd9c050dd82285299bd6922db2a7cf19afb00fdb936ec561ce5")
            .asCompatibleSubstituteFor("postgres"));
  }
}
