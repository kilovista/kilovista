// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package io.kilovista.messaging;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;
import org.apache.kafka.common.header.internals.RecordHeaders;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.core.JacksonException;

class RivalMessagesTest {
  private record Sample(int round) {}

  @Test
  @SuppressWarnings("PMD.UnitTestContainsTooManyAsserts")
  void requiresAResolvableBootstrapHost() {
    assertTrue(RivalMessages.resolved(List.of("127.0.0.1:9092")), "Loopback");
    assertFalse(RivalMessages.resolved(List.of("missing.invalid:9092")), "Unresolved");
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "{}",
        "{\"round\":\"1\"}",
        "{\"round\":1.5}",
        "{\"round\":1}{}",
        "{\"round\":null}",
        "{\"round\":1,\"extra\":2}"
      })
  void rejectsAmbiguousAndIncompatibleMessages(String input) {
    assertThrows(JacksonException.class, () -> RivalMessages.JSON.readValue(input, Sample.class));
  }

  @Test
  void spreadsEachRunAcrossTheActualPartitionCount() {
    var id = UUID.randomUUID();
    var partitions =
        IntStream.range(0, 7)
            .mapToObj(i -> RivalMessages.portion(id, 1, i, 0, "{}", null, 7).partition())
            .distinct()
            .toList();
    assertEquals(7, partitions.size(), "All partitions receive work");
  }

  @Test
  @SuppressWarnings("PMD.UnitTestContainsTooManyAsserts")
  void preservesTheAttemptAndTraceOnTheWire() {
    var id = UUID.randomUUID();
    var message = RivalMessages.portion(id, 3, 7, 5, "{}", "test", 4);
    assertEquals(5, RivalMessages.attempt(message.headers()), "Round delivery generation");
    assertEquals(id + ":3:7", message.key(), "Stable portion key");
    assertEquals(2, message.headers().toArray().length, "Trace and attempt");
    var headers = new RecordHeaders();
    assertEquals(0, RivalMessages.attempt(headers), "Legacy delivery");
    headers.add("rival-attempt", new byte[1]);
    assertEquals(-1, RivalMessages.attempt(headers), "Malformed generation");
    headers.add("rival-attempt", null);
    assertEquals(-1, RivalMessages.attempt(headers), "Absent value");
  }
}
