// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.simulation.internal;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayOutputStream;
import java.nio.file.Path;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;
import java.util.stream.IntStream;
import java.util.zip.GZIPOutputStream;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.ServletWebRequest;
import tools.jackson.databind.json.JsonMapper;

final class WorldDayControllerTest {
  private static ServletWebRequest request() {
    return new ServletWebRequest(new MockHttpServletRequest("GET", "/"));
  }

  private static final String KEY = "55-staggered-25";

  @Test
  void worldDayDomainMatchesTheContractBeforeAnySimulation() {
    var contract =
        JsonMapper.builder()
            .build()
            .readTree(Path.of(System.getProperty("campaign.openapi")).toFile());
    var pattern =
        Pattern.compile(
            contract
                .required("paths")
                .required(WorldDayController.ROOT + "{selection}")
                .required("get")
                .required("parameters")
                .required(0)
                .required("schema")
                .required("pattern")
                .asString());
    for (var mode : List.of("synchronised", "staggered", "coordinated")) {
      for (int night = 0; night <= 100; night++) {
        for (int battery = 0; battery <= 100; battery += 25) {
          String key = night + "-" + mode + "-" + battery;
          assertEquals(pattern.matcher(key).matches(), accepted(key), key);
        }
      }
    }
  }

  private static boolean accepted(String selection) {
    try {
      WorldDayController.prepare(selection);
      return true;
    } catch (IllegalArgumentException invalid) {
      return false;
    }
  }

  @Test
  void sharesConcurrentMisses() throws Exception {
    var controller = new WorldDayController();
    try (var pool = Executors.newFixedThreadPool(8)) {
      var reads =
          IntStream.range(0, 24)
              .mapToObj(i -> pool.submit(() -> controller.day(KEY, request())))
              .toList();
      var first = reads.getFirst().get();
      assertAll(reads.stream().map(read -> () -> assertSame(first, read.get(), "shared")));
    }
  }

  @Test
  void evictsOldestAndRegeneratesSameTag() {
    var controller = new WorldDayController();
    var first = controller.day(KEY, request());
    for (int i = 0; i < WorldDayController.CAPACITY; i++) {
      controller.day(i * 5 + "-synchronised-0", request());
    }
    var replay = controller.day(KEY, request());
    assertAll(
        () -> assertNotSame(first, replay, "oldest evicted"),
        () -> assertEquals(first.getHeaders().getETag(), replay.getHeaders().getETag(), "stable"));
  }

  @Test
  void fitsCompressedBudget() throws Exception {
    var response = new WorldDayController().day("100-coordinated-100", request());
    var bytes = new ByteArrayOutputStream();
    try (var gzip = new GZIPOutputStream(bytes)) {
      gzip.write(Objects.requireNonNull(response.getBody()));
    }
    assertTrue(bytes.size() < 150_000, "compressed day");
  }
}
