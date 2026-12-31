// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.RivalMatch;
import com.kilovista.engine.RivalMatch.Result;
import com.kilovista.engine.world.district.Finale.Portion;
import com.kilovista.engine.world.district.Finale.Slice;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class PortionTest {
  private static final Finale FIRST = new Finale(0, false, false);
  private static final Finale SECOND = new Finale(0, true, false);
  private static final Portion WORK = new Portion(1, 65, 66, List.of(FIRST, SECOND));
  private static final Slice A = new Slice(FIRST, 65, ".Q");
  private static final Slice B = new Slice(SECOND, 65, "AB");

  @Test
  void acceptsCompleteResultsInAnyOrder() {
    var work = new RivalMatch.Work(RivalMatch.VERSION, UUID.randomUUID(), 2, 0, WORK);
    var result = new Result(work.version(), work.id(), 2, 0, work.run().slices().reversed());
    assertTrue(work.accepts(result), "Reordered worker output");
  }

  @Test
  void rejectsCompleteSlicesForAnotherAssignment() {
    var id = UUID.randomUUID();
    var version = RivalMatch.VERSION;
    var work = new RivalMatch.Work(version, id, 2, 0, WORK);
    var slices = List.of(A, B);
    for (var result :
        List.of(
            new Result("other", id, 2, 0, slices),
            new Result(version, UUID.randomUUID(), 2, 0, slices),
            new Result(version, id, 1, 0, slices),
            new Result(version, id, 2, 1, slices))) {
      assertFalse(work.accepts(result), result.toString());
    }
  }

  @Test
  void rejectsMissingExtraDuplicateAndUnassignedPlans() {
    var other = new Slice(new Finale(1, false, false), 65, "AB");
    for (var slices : List.of(List.of(A), List.of(A, B, other), List.of(A, A), List.of(A, other))) {
      assertFalse(WORK.accepts(slices), slices.toString());
    }
  }

  @Test
  void rejectsWrongStartDayLengthOrAlphabet() {
    for (var slice :
        List.of(
            new Slice(FIRST, 1, ".Q"),
            new Slice(FIRST, 65, "."),
            new Slice(FIRST, 65, "..."),
            new Slice(FIRST, 65, ".R"))) {
      assertFalse(WORK.accepts(List.of(slice, B)), slice.toString());
    }
  }
}
