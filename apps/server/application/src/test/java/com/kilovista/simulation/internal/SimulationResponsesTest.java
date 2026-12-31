// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.simulation.internal;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.util.Objects;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.ServletWebRequest;

class SimulationResponsesTest {
  private static final String HOT = "hot";

  private static final String COLD = "cold";

  private static ServletWebRequest read() {
    return new ServletWebRequest(new MockHttpServletRequest("GET", "/"));
  }

  @Test
  void warmAndIndependentReadsCanFinishDuringAColdMiss() throws Exception {
    var responses = new SimulationResponses(4, 1024, 2);
    var first = responses.get(read(), HOT, () -> 1);
    var started = new CountDownLatch(1);
    var release = new CompletableFuture<Integer>();
    var loads = new AtomicInteger();
    Supplier<Integer> compute =
        () -> {
          loads.incrementAndGet();
          started.countDown();
          return release.join();
        };
    try (var pool = Executors.newFixedThreadPool(4)) {
      var slow = pool.submit(() -> responses.get(read(), COLD, compute));
      try {
        boolean active = started.await(5, TimeUnit.SECONDS);
        var same = pool.submit(() -> responses.get(read(), COLD, compute));
        var hot = pool.submit(() -> responses.get(read(), HOT, () -> 7));
        var other = pool.submit(() -> responses.get(read(), "independent", () -> 11));
        var hit = hot.get(5, TimeUnit.SECONDS);
        var independent = other.get(5, TimeUnit.SECONDS);
        release.complete(2);
        assertAll(
            () -> assertTrue(active, "Cold calculation started"),
            () -> assertSame(first, hit, "Immediate hit"),
            () -> assertEquals(200, independent.getStatusCode().value(), "Distinct miss"),
            () ->
                assertSame(
                    slow.get(5, TimeUnit.SECONDS), same.get(5, TimeUnit.SECONDS), "Single result"),
            () -> assertEquals(1, loads.get(), "Compute just once"));
      } finally {
        release.complete(2);
      }
    }
  }

  @Test
  void independentLoadsRespectTheCpuBudgetAndDoNotDelayHits() throws Exception {
    var responses = new SimulationResponses(4, 1024, 1);
    var first = responses.get(read(), HOT, () -> 1);
    var started = new CountDownLatch(1);
    var release = new CompletableFuture<Integer>();
    var waiting = new CountDownLatch(1);
    try (var pool = Executors.newFixedThreadPool(3)) {
      var slow =
          pool.submit(
              () ->
                  responses.get(
                      read(),
                      COLD,
                      () -> {
                        started.countDown();
                        return release.join();
                      }));
      try {
        boolean active = started.await(5, TimeUnit.SECONDS);
        var queued =
            pool.submit(
                () -> {
                  waiting.countDown();
                  return responses.get(read(), "queued", release::isDone);
                });
        boolean submitted = waiting.await(5, TimeUnit.SECONDS);
        var hit = pool.submit(() -> responses.get(read(), HOT, () -> 7)).get(5, TimeUnit.SECONDS);
        release.complete(2);
        slow.get(5, TimeUnit.SECONDS);
        var body = Objects.requireNonNull(queued.get(5, TimeUnit.SECONDS).getBody());
        assertAll(
            () -> assertTrue(active && submitted, "Concurrent requests"),
            () -> assertSame(first, hit, "Immediate hit with no free permits"),
            () ->
                assertEquals(
                    "true",
                    new String(body, StandardCharsets.UTF_8),
                    "A second miss starts only after the first finishes"));
      } finally {
        release.complete(2);
      }
    }
  }

  @Test
  void failedLoadLeavesNoCacheEntryOrHeldPermit() {
    var responses = new SimulationResponses(2, 1024, 1);
    assertAll(
        () ->
            assertThrows(
                CompletionException.class,
                () ->
                    responses.get(
                        read(),
                        COLD,
                        () -> {
                          throw new IllegalStateException("test");
                        }),
                "Propagate a failed computation"),
        () ->
            assertEquals(
                200,
                responses.get(read(), COLD, () -> 8).getStatusCode().value(),
                "Retry on the same key"));
  }

  @Test
  void byteLimitEvictsBeforeTheEntryLimit() {
    var responses = new SimulationResponses(16, 5, 1);
    var first = responses.get(read(), HOT, () -> 123);
    responses.get(read(), COLD, () -> 456);
    assertNotSame(
        first, responses.get(read(), HOT, () -> 123), "Two three-byte payloads cannot fit");
  }

  @Test
  void aValidatorCanAvoidWorkAfterEvictionOrRestart() {
    var responses = new SimulationResponses(1, 1, 1);
    var tag = Objects.requireNonNull(responses.get(read(), HOT, () -> 10).getHeaders().getETag());
    var request = new MockHttpServletRequest("GET", "/");
    request.addHeader("If-None-Match", tag);
    var response =
        new SimulationResponses(1, 1, 1)
            .get(
                new ServletWebRequest(request),
                HOT,
                () -> {
                  throw new AssertionError("A matching tag must bypass calculation");
                });
    assertEquals(304, response.getStatusCode().value(), "Validated before simulation");
  }
}
