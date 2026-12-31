// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import com.kilovista.result.api.JobResults.Snapshot;
import com.kilovista.result.api.RunStatus;
import java.util.UUID;

/** A committed run-scoped progress snapshot. */
public record RunProgressEvent(
    UUID runId,
    long eventId,
    RunStatus status,
    long completedUnits,
    long totalUnits,
    Snapshot parameters) {
  public boolean terminal() {
    return status == RunStatus.COMPLETED
        || status == RunStatus.FAILED
        || status == RunStatus.CANCELLED;
  }
}
