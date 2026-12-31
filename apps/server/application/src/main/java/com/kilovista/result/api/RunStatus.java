// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.api;

/** Public lifecycle state stored for a run. */
public enum RunStatus {
  QUEUED("queued"),
  RUNNING("running"),
  COMPLETED("completed"),
  FAILED("failed"),
  CANCELLED("cancelled");

  private final String wireValue;

  RunStatus(String databaseValue) {
    wireValue = databaseValue;
  }

  public boolean terminal() {
    return switch (this) {
      case COMPLETED, FAILED, CANCELLED -> true;
      case QUEUED, RUNNING -> false;
    };
  }

  public String databaseValue() {
    return wireValue;
  }

  public static RunStatus fromDatabase(String value) {
    for (RunStatus status : values()) {
      if (status.wireValue.equals(value)) {
        return status;
      }
    }
    throw new IllegalArgumentException("Unknown run status: " + value);
  }
}
