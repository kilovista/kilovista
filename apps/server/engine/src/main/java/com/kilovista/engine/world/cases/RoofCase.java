// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.cases;

import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.WorldEstate;
import com.kilovista.engine.world.WorldTime;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.stream.IntStream;

/** East-west roof. One shared street meter, quarter hours from Warsaw noon. */
public final class RoofCase {
  public enum Direction {
    EAST,
    SOUTH,
    WEST,
    SPLIT
  }

  static final double ENERGY_KWH = 240;

  static final double SHARE = .5;

  static final List<Integer> PANELS = List.of(6, 10, 14, 18, 22);

  static final Conditions BASE = new Conditions(1, 1, 1);

  private static final List<WorldEstate.House> HOMES =
      WorldEstate.generate(WorldEstate.DEFAULT_SEED, WorldEstate.DEFAULT_HOUSE_COUNT)
          .houses()
          .subList(0, 8);

  private RoofCase() {}

  record Conditions(double light, double use, double line) {}

  public record Step(int index, double madeW, double loadW) {
    public double exportW() {
      return Math.max(0, madeW - loadW);
    }

    public double usedW() {
      return Math.min(loadW, madeW);
    }
  }

  public record Result(Direction direction, int panels, List<Step> steps, double limitW) {
    public Result {
      steps = List.copyOf(steps);
    }

    public Step peak() {
      return steps.stream().max(Comparator.comparingDouble(Step::exportW)).orElseThrow();
    }

    public double madeKwh() {
      return steps.stream().mapToDouble(Step::madeW).sum() * WorldTime.STEP_MINUTES / 60000;
    }

    public double usedKwh() {
      return steps.stream().mapToDouble(Step::usedW).sum() * WorldTime.STEP_MINUTES / 60000;
    }

    public double eveningShare() {
      var evening = steps.subList(20, 32);
      return evening.stream().mapToDouble(Step::usedW).sum()
          / evening.stream().mapToDouble(Step::loadW).sum();
    }

    public boolean line() {
      return peak().exportW() <= limitW;
    }

    public boolean energy() {
      return madeKwh() >= ENERGY_KWH;
    }

    public boolean evening() {
      return eveningShare() >= SHARE;
    }

    public int stars() {
      return (line() ? 1 : 0) + (energy() ? 1 : 0) + (evening() ? 1 : 0);
    }
  }

  public static List<Result> choices() {
    return choices(BASE);
  }

  static List<Result> choices(Conditions conditions) {
    var day = RoofSun.day(Season.SUMMER, conditions.light());
    return choices(conditions, day);
  }

  static List<Result> choices(Conditions conditions, List<RoofSun> day) {
    return Arrays.stream(Direction.values())
        .flatMap(d -> PANELS.stream().map(n -> simulate(day, d, n, conditions)))
        .toList();
  }

  private static Result simulate(
      List<RoofSun> day, Direction d, int panels, Conditions conditions) {
    var steps =
        IntStream.range(0, day.size())
            .mapToObj(
                i -> {
                  double load = HOMES.stream().mapToDouble(h -> h.baseW().get(i)).sum();
                  return new Step(
                      i, day.get(i).ac(d) * HOMES.size() * panels * .4, load * conditions.use());
                })
            .toList();
    return new Result(d, panels, steps, 30000 * conditions.line());
  }
}
