// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

final class RunRetentionService {
  private static final Logger LOGGER = LoggerFactory.getLogger(RunRetentionService.class);

  private static final int BATCH = 200;

  private final RunRetentionRepository repository;

  private final ResultRetentionProperties properties;

  private final Clock clock;

  RunRetentionService(
      RunRetentionRepository repository, ResultRetentionProperties properties, Clock clock) {
    this.repository = repository;
    this.properties = properties;
    this.clock = clock;
  }

  int removeExpired() {
    if (!properties.enabled()) {
      return 0;
    }
    Instant now = clock.instant();
    Instant keptAfter = now.minus(properties.maxAge());
    Instant settledBefore = now.minus(properties.minAge());
    int runs = 0;

    List<UUID> batch;
    do {
      batch = repository.expiredRuns(keptAfter, settledBefore, properties.maxRuns(), BATCH);
      for (UUID runId : batch) {
        repository.delete(runId);
        runs++;
      }
    } while (batch.size() == BATCH);
    if (runs > 0 && LOGGER.isInfoEnabled()) {
      LOGGER.info("Retention removed {} runs", runs);
    }
    return runs;
  }
}
