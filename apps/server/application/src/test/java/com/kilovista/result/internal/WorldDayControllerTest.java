// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayOutputStream;
import java.util.Objects;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;
import java.util.zip.GZIPOutputStream;
import org.junit.jupiter.api.Test;

final class WorldDayControllerTest {
  private static final String KEY = "55-staggered-25";

  @Test
  void sharesConcurrentMisses() throws Exception {
    var controller = new WorldDayController();
    try (var pool = Executors.newFixedThreadPool(8)) {
      var reads =
          IntStream.range(0, 24).mapToObj(i -> pool.submit(() -> controller.day(KEY))).toList();
      var first = reads.getFirst().get();
      assertAll(reads.stream().map(read -> () -> assertSame(first, read.get(), "shared")));
    }
  }

  @Test
  void evictsOldestAndRegeneratesSameTag() {
    var controller = new WorldDayController();
    var first = controller.day(KEY);
    for (int i = 0; i < WorldDayController.CAPACITY; i++) {
      controller.day(i * 5 + "-synchronised-0");
    }
    var replay = controller.day(KEY);
    assertAll(
        () -> assertNotSame(first, replay, "oldest evicted"),
        () -> assertEquals(first.getHeaders().getETag(), replay.getHeaders().getETag(), "stable"));
  }

  @Test
  void fitsCompressedBudget() throws Exception {
    var response = new WorldDayController().day("100-coordinated-100");
    var bytes = new ByteArrayOutputStream();
    try (var gzip = new GZIPOutputStream(bytes)) {
      gzip.write(Objects.requireNonNull(response.getBody()));
    }
    assertTrue(bytes.size() < 150_000, "compressed day");
  }
}
