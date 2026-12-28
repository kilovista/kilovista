// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.RandomCases;
import java.util.Random;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class ValleyPlannerTest {
  @Test
  void minimizesPeakAcrossTheWholeBlock() {
    var planner = new ValleyPlanner();
    planner.addForecast(0, 0, 10000);
    planner.addForecast(1, 0, 0);
    planner.addForecast(2, 500, 500);
    planner.addForecast(3, 3000, 3000);
    assertEquals(1, planner.place(new double[] {1000, 500}, 0, 2), "Lowest VA peak");
  }

  @Test
  void breaksTiesByEarliestStart() {
    var planner = new ValleyPlanner();
    assertEquals(7, planner.place(new double[] {100}, 7, 10), "Earliest tied start");
  }

  @Test
  void restrictsStartsToTheInclusiveWindow() {
    var planner = new ValleyPlanner();
    planner.addForecast(4, 500, 0);
    planner.addForecast(5, 200, 0);
    var block = new double[] {100};
    assertEquals(5, planner.place(block, 4, 5), "Last start beats first");
  }

  @Test
  void acceptsASingleStart() {
    var planner = new ValleyPlanner();
    assertEquals(4, planner.place(new double[] {100}, 4, 4), "Only legal start");
  }

  @Test
  void rejectsAnEmptyWindow() {
    var planner = new ValleyPlanner();
    var block = new double[] {100};
    assertThrows(IllegalArgumentException.class, () -> planner.place(block, 5, 4), "Empty window");
  }

  @Test
  void removingAPlacedBlockRestoresTheForecast() {
    var planner = new ValleyPlanner();
    var block = new double[] {500, 200};
    int start = planner.place(block, 0, 2);
    int second = planner.place(block, 0, 2);
    planner.remove(block, start);
    int third = planner.place(block, 0, 4);
    assertAll(
        () -> assertEquals(2, second, "First block occupies both steps"),
        () -> assertEquals(0, third, "Both steps are free again"));
  }

  @RandomCases(tries = 500, seed = 2026110717L)
  void noLegalStartHasALowerPeak(long seed) {
    var random = new Random(seed);
    var net = random.doubles(WorldTime.STEPS, -10000, 20000).toArray();
    var base = random.doubles(WorldTime.STEPS, 0, 20000).toArray();
    var block = random.doubles(random.nextInt(1, 33), 0, 7200).toArray();
    int first = random.nextInt(net.length - block.length + 1);
    int last = random.nextInt(first, net.length - block.length + 1);
    var planner = new ValleyPlanner();
    for (int i = 0; i < net.length; i++) {
      planner.addForecast(i, net[i], base[i]);
    }
    int start = planner.place(block, first, last);
    assertTrue(first <= start && start <= last, "Inside the start window");
    double chosen = peak(net, base, block, start);
    for (int other = first; other <= last; other++) {
      assertTrue(chosen <= peak(net, base, block, other), "Minimum peak over all starts");
    }
  }

  private static double peak(double[] net, double[] base, double[] block, int start) {
    return IntStream.range(start, start + block.length)
        .mapToDouble(i -> WorldPower.transformerVa(net[i] + block[i - start], base[i]))
        .max()
        .orElseThrow();
  }
}
