// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.api;

import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.http.ResponseEntity;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

/** Progress snapshots and replay for background jobs. */
public interface JobResults {
  UUID enqueue();

  boolean lockActive(UUID id);

  void start(UUID id);

  void finish(UUID id, RunStatus status);

  record Snapshot(int round, int plansStart, int plansLeft, int bestSafe, int bestDays) {}

  void progress(UUID id, Snapshot snapshot, int completed, int total);

  ResponseEntity<StreamingResponseBody> stream(UUID id, @Nullable String cursor);
}
