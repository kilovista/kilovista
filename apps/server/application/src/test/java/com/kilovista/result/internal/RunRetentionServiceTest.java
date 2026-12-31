// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.boot.ApplicationArguments;
import org.springframework.core.Ordered;

@SuppressWarnings({
  "PMD.UnitTestContainsTooManyAsserts",
  "PMD.UnitTestAssertionsShouldIncludeMessage"
})
class RunRetentionServiceTest {
  private static final Instant NOW = Instant.parse("2026-10-14T12:00:00Z");

  private final RunRetentionRepository repository = mock(RunRetentionRepository.class);
  private final SimpleMeterRegistry metrics = new SimpleMeterRegistry();

  @Test
  void selectsByAgeCountAndMinimumAge() {
    when(repository.deleteExpired(any(), any(), anyInt(), anyInt())).thenReturn(0);

    int removed = service().removeExpired();

    verify(repository)
        .deleteExpired(NOW.minus(Duration.ofDays(2)), NOW.minus(Duration.ofHours(1)), 100, 200);

    assertEquals(0, removed);
  }

  @Test
  void continuesWhileBatchesAreFull() {
    when(repository.deleteExpired(any(), any(), anyInt(), anyInt())).thenReturn(200, 1);
    int removed = service().removeExpired();

    assertEquals(201, removed);
    verify(repository, times(2)).deleteExpired(any(), any(), anyInt(), anyInt());
  }

  @Test
  void disabledRetentionDoesNotReadOrDeleteRuns() {
    var disabled =
        new RunRetentionService(
            repository,
            new ResultRetentionProperties(false, Duration.ZERO, 0, Duration.ZERO),
            Clock.fixed(NOW, ZoneOffset.UTC));

    assertEquals(0, disabled.removeExpired());
    verifyNoInteractions(repository);
  }

  @Test
  void startupToleratesAnUnavailableRetentionPass() {
    var scheduler = new RunRetentionScheduler(service(), metrics);
    when(repository.deleteExpired(any(), any(), anyInt(), anyInt()))
        .thenThrow(new IllegalStateException("database"));
    assertEquals(Ordered.HIGHEST_PRECEDENCE, scheduler.getOrder());
    Assertions.assertDoesNotThrow(() -> scheduler.run(mock(ApplicationArguments.class)));
  }

  @Test
  void publishesSuccessOnlyAfterAllBatchesComplete() {
    var scheduler = new RunRetentionScheduler(service(), metrics);
    var completed = metrics.get("run.retention.last.success.seconds").gauge();
    var failure = new IllegalStateException("database unavailable");
    when(repository.deleteExpired(any(), any(), anyInt(), anyInt()))
        .thenThrow(failure)
        .thenReturn(200, 1)
        .thenThrow(failure);
    scheduler.apply();
    assertEquals(0, completed.value(), "No successful pass yet");
    scheduler.apply();
    double latest = completed.value();
    Assertions.assertTrue(latest > 0, "A complete pass publishes its time");
    scheduler.apply();
    assertEquals(latest, completed.value(), "A failure preserves the latest success");
    assertEquals(201, metrics.get("run.retention.deleted").counter().count(), "Both batches");
    assertEquals(2, metrics.get("run.retention.failures").counter().count(), "Failures");
  }

  @Test
  void schedulerKeepsRunningAfterAFailedPass() {
    RunRetentionService service = mock(RunRetentionService.class);
    doThrow(new IllegalStateException("database")).when(service).removeExpired();

    new RunRetentionScheduler(service, metrics).apply();

    verify(service).removeExpired();
  }

  private RunRetentionService service() {
    return new RunRetentionService(
        repository,
        new ResultRetentionProperties(true, Duration.ofDays(2), 100, Duration.ofHours(1)),
        Clock.fixed(NOW, ZoneOffset.UTC));
  }
}
