// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

import com.kilovista.engine.RandomCases.IntRange;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

class RandomCasesTest {
  private record Small(@IntRange(min = 1, max = 2) int n, boolean flag) {}

  private record Large(@IntRange(min = -20, max = 90) int n, long seed) {}

  private static List<List<Object>> rows(Class<?> type, long seed) {
    var parameters = type.getDeclaredConstructors()[0].getParameters();
    return RandomCases.Provider.generate(parameters, 12, seed)
        .map(row -> Arrays.asList(row.get()))
        .toList();
  }

  @Test
  void exhaustsSmallDomainsOnce() {
    var rows = rows(Small.class, 1);
    var expected = Set.of(List.of(1, false), List.of(1, true), List.of(2, false), List.of(2, true));
    assertAll(
        () -> assertEquals(4, rows.size(), "No repetitions"),
        () -> assertEquals(expected, Set.copyOf(rows), "All pairs"));
  }

  @Test
  void startsAtBoundsAndReplaysBySeed() {
    var rows = rows(Large.class, 1);
    assertAll(
        () -> assertEquals(12, rows.size(), "Trial budget"),
        () -> assertEquals(List.of(-20, Long.MIN_VALUE), rows.getFirst(), "Minimum"),
        () -> assertEquals(List.of(90, Long.MAX_VALUE), rows.get(1), "Maximum"),
        () -> assertEquals(rows, rows(Large.class, 1), "Replay"),
        () -> assertNotEquals(rows, rows(Large.class, 2), "Different seed"));
  }
}
