// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.kilovista.result.api.RunStatus;
import com.kilovista.result.internal.ProgressReaders.Page;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class ProgressReadersTest {
  private static final UUID ID = UUID.fromString("018f7e2a-4b1c-7abc-8def-0123456789ab");

  private static final Duration LONG_WAIT = Duration.ofMinutes(1);

  @Test
  void manySubscribersShareOneReadAndReleaseTheLastPage() throws Exception {
    var readers = new ProgressReaders();
    var held = readers.subscribe(ID);
    var loads = new AtomicInteger();
    var pages = sharedReads(readers, loads);
    var first = pages.getFirst();
    readers.unsubscribe(ID, held);
    var fresh = readers.subscribe(ID);
    readers.unsubscribe(ID, fresh);
    assertAll(
        () -> assertEquals(1, loads.get(), "Only one page load for the group"),
        () -> assertAll(pages.stream().map(page -> () -> assertSame(first, page, "Shared page"))),
        () -> assertNotSame(held, fresh, "No retained group after the last disconnect"));
  }

  private static List<Page> sharedReads(ProgressReaders readers, AtomicInteger loads)
      throws Exception {
    try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
      var jobs =
          IntStream.range(0, 128)
              .mapToObj(
                  index ->
                      pool.submit(
                          () -> {
                            var group = readers.subscribe(ID);
                            try {
                              return group
                                  .current()
                                  .read(
                                      42,
                                      () -> {
                                        loads.incrementAndGet();
                                        return new Page(List.of(), false);
                                      });
                            } finally {
                              readers.unsubscribe(ID, group);
                            }
                          }))
              .toList();
      var pages = new ArrayList<Page>();
      for (var job : jobs) {
        pages.add(job.get(5, TimeUnit.SECONDS));
      }
      return pages;
    }
  }

  @Test
  void changesAreRunScopedAndAnOldTimeoutCannotInvalidateNewData() throws Exception {
    var readers = new ProgressReaders();
    var group = readers.subscribe(ID);
    var first = group.current();
    readers.committed(new UUID(0, 0));
    var unchanged = group.current();
    readers.committed(ID);
    var next = group.current();
    group.await(first, Duration.ZERO);
    var current = group.current();
    group.await(current, Duration.ZERO);
    assertAll(
        () -> assertSame(first, unchanged, "No unrelated wakeup"),
        () -> assertNotSame(first, next, "Local commit"),
        () -> assertSame(next, current, "Already refreshed"),
        () -> assertNotSame(current, group.current(), "Fallback for remote commits"));
  }

  @Test
  void aCommitDuringReplayIsNotLostBeforeTheWaitBegins() throws Exception {
    var repository = mock(RunProgressRepository.class);
    var streams = new RunProgressStreamService(repository, LONG_WAIT, LONG_WAIT);
    var initial = new RunProgressEvent(ID, 1, RunStatus.RUNNING, 0, 1, ContractProgress.PARAMETERS);
    var last = new RunProgressEvent(ID, 2, RunStatus.COMPLETED, 1, 1, ContractProgress.PARAMETERS);
    when(repository.findAfter(ID, 0, 100))
        .thenAnswer(
            ignored -> {
              streams.committed(ID);
              return List.of(initial);
            });
    when(repository.findAfter(ID, 1, 100)).thenReturn(List.of(last));
    try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
      var output = new ByteArrayOutputStream();
      var stream =
          pool.submit(
              () -> {
                streams.write(ID, 0, null, output);
                return output.toString(StandardCharsets.UTF_8);
              });
      try {
        var body = stream.get(5, TimeUnit.SECONDS);
        assertAll(
            () -> assertTrue(body.contains(ID + ":2"), "Terminal commit before fallback"),
            () -> assertFalse(body.contains("keep-alive"), "No idle heartbeat"));
      } finally {
        streams.endStreams();
      }
    }
  }

  @Test
  void closingTheServerWakesIdleReaders() throws Exception {
    var ready = new CountDownLatch(1);
    var repository = mock(RunProgressRepository.class);
    var streams = new RunProgressStreamService(repository, LONG_WAIT, LONG_WAIT);
    when(repository.status(ID))
        .thenAnswer(
            ignored -> {
              ready.countDown();
              return RunStatus.RUNNING;
            });
    try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
      var stream =
          pool.submit(
              () -> {
                var output = new ByteArrayOutputStream();
                streams.write(ID, 0, null, output);
                return output.size();
              });
      var started = ready.await(5, TimeUnit.SECONDS);
      streams.endStreams();
      assertAll(
          () -> assertTrue(started, "Reader subscribed"),
          () -> assertEquals(0, stream.get(5, TimeUnit.SECONDS), "Shutdown emits no fake event"));
    }
  }

  @Test
  void anInterruptedWriterPreservesTheInterruptFlag() throws Exception {
    try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
      var interrupted =
          pool.submit(
              () -> {
                var group = new ProgressReaders().subscribe(ID);
                Thread.currentThread().interrupt();
                try {
                  group.await(group.current(), LONG_WAIT);
                  return false;
                } catch (IOException stopped) {
                  return stopped.getCause() instanceof InterruptedException
                      && Thread.currentThread().isInterrupted();
                }
              });
      assertTrue(interrupted.get(5, TimeUnit.SECONDS), "Interrupt propagated to the container");
    }
  }
}
