// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;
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

  @Test
  void selectsByAgeCountAndMinimumAge() {
    when(repository.expiredRuns(any(), any(), anyInt(), anyInt())).thenReturn(List.of());

    int removed = service().removeExpired();

    verify(repository)
        .expiredRuns(NOW.minus(Duration.ofDays(2)), NOW.minus(Duration.ofHours(1)), 100, 200);

    assertEquals(0, removed);
  }

  @Test
  void continuesWhileBatchesAreFull() {
    List<UUID> full = IntStream.range(0, 200).mapToObj(index -> UUID.randomUUID()).toList();
    UUID last = UUID.randomUUID();
    when(repository.expiredRuns(any(), any(), anyInt(), anyInt()))
        .thenReturn(full)
        .thenReturn(List.of(last));
    int removed = service().removeExpired();

    assertEquals(201, removed);
    verify(repository).delete(last);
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
  void startupPropagatesRetentionFailureBeforeReadiness() {
    var scheduler = new RunRetentionScheduler(service());
    when(repository.expiredRuns(any(), any(), anyInt(), anyInt()))
        .thenThrow(new IllegalStateException("database"));
    assertEquals(Ordered.HIGHEST_PRECEDENCE, scheduler.getOrder());
    Assertions.assertThrows(
        IllegalStateException.class, () -> scheduler.run(mock(ApplicationArguments.class)));
  }

  @Test
  void schedulerKeepsRunningAfterAFailedPass() {
    RunRetentionService service = mock(RunRetentionService.class);
    doThrow(new IllegalStateException("database")).when(service).removeExpired();

    new RunRetentionScheduler(service).apply();

    verify(service).removeExpired();
  }

  private RunRetentionService service() {
    return new RunRetentionService(
        repository,
        new ResultRetentionProperties(true, Duration.ofDays(2), 100, Duration.ofHours(1)),
        Clock.fixed(NOW, ZoneOffset.UTC));
  }
}
