// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class PlanCodeTest {
  @Test
  void everyPackedPlanRetainsItsWireOrder() {
    var indexes = IntStream.range(0, 16384).filter(i -> (i & 14) != 14).boxed().toList();
    var decoded =
        IntStream.range(0, PlanCode.SIZE)
            .filter(PlanCode::valid)
            .mapToObj(Finale::plan)
            .map(Finale::index)
            .toList();
    assertEquals(indexes, decoded, "The original ordering includes every legal plan exactly once");
  }

  @Test
  void groupingDependsOnlyOnLoadChangingChoices() {
    for (int i = 0; i < PlanCode.SIZE; i++) {
      if (PlanCode.valid(i)) {
        assertEquals(i & ~(1020 * 4), Finale.plan(i).group(), "Original forecast group " + i);
      }
    }
  }

  @Test
  void rejectsOutOfRangeAndRedundantTimers() {
    for (int i : List.of(-1, 14, 15, PlanCode.SIZE, Integer.MAX_VALUE)) {
      assertThrows(IllegalArgumentException.class, () -> Finale.plan(i), "Invalid plan " + i);
    }
  }
}
