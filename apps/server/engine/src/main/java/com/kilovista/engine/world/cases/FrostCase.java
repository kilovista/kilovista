// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.cases;

import com.kilovista.engine.heatpump.HeatPumpBuilding;
import com.kilovista.engine.heatpump.HeatPumpModel;
import com.kilovista.engine.thermal.ThermalComfort;
import com.kilovista.engine.thermal.ThermalKernel;
import com.kilovista.engine.thermal.ThermalNetwork;
import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.WorldDay;
import com.kilovista.engine.world.WorldEstate;
import com.kilovista.engine.world.WorldTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.stream.IntStream;

/** Before the frost. The residents are home all day. Quarters count from Warsaw noon. */
public final class FrostCase {
  private static final double WALL_TOLERANCE_C = 1e-8;

  static final int FRONT = 20;

  static final int RELEASE = 32;

  static final double LOWER_C = 19;

  static final double UPPER_C = 22.5;

  static final double LIMIT_W = 2025;

  static final int MORNING = 68;

  static final double TARGET_C = 20;

  public enum Limit {
    FULL(Double.POSITIVE_INFINITY),
    LIGHT(600),
    HALF(400),
    DEEP(250),
    OFF(0);

    private final double watts;

    Limit(double watts) {
      this.watts = watts;
    }

    public double capW() {
      return watts;
    }
  }

  static final Conditions BASE = new Conditions(1, 1, 1);

  static final WorldDay SNAP = WorldDay.eveningFront(-4, 0.4, 0);

  private static final List<Double> LOAD =
      WorldEstate.generate(WorldEstate.DEFAULT_SEED, WorldEstate.DEFAULT_HOUSE_COUNT)
          .houses()
          .get(22)
          .baseW();

  private static final int SECONDS = WorldTime.STEP_MINUTES * 60;

  private FrostCase() {}

  record Conditions(double insulation, double mass, double weather) {
    ThermalNetwork network() {
      return new ThermalNetwork(12_000_000 * mass, insulation / 68, 0.001);
    }
  }

  public record Step(
      int index,
      double outdoorC,
      HeatPumpBuilding.Step heating,
      double householdW,
      double pricePerKwh,
      ThermalComfort.Assessment comfort) {
    public double connectionW() {
      return householdW + heating.operation().electricW();
    }

    public double kwh() {
      return connectionW() * SECONDS / 3_600_000;
    }

    // Each exponential is monotone. Keep both sides of instantaneous air jumps.
    Temperature extreme(boolean minimum) {
      var air = heating.thermal().airTrajectory();
      if (minimum ? air.terminalC() < air.initialC() : air.terminalC() > air.initialC()) {
        return new Temperature(index + 1, air.terminalC());
      }
      return new Temperature(index, air.initialC());
    }
  }

  public record Temperature(int index, double celsius) {}

  public record Result(int degrees, Limit limit, List<Step> steps, double kwh, double bill) {
    public Result {
      steps = List.copyOf(steps);
    }

    public Temperature low() {
      return steps.stream()
          .map(s -> s.extreme(true))
          .min(Comparator.comparingDouble(Temperature::celsius))
          .orElseThrow();
    }

    public Temperature high() {
      return steps.stream()
          .map(s -> s.extreme(false))
          .max(Comparator.comparingDouble(Temperature::celsius))
          .orElseThrow();
    }

    public Step peak() {
      return steps.subList(FRONT, RELEASE).stream()
          .max(Comparator.comparingDouble(Step::connectionW))
          .orElseThrow();
    }

    public boolean warm() {
      return steps.stream().allMatch(s -> s.comfort().underSeconds() == 0);
    }

    public boolean connected() {
      return peak().connectionW() < LIMIT_W;
    }

    public boolean fresh() {
      return steps.stream().allMatch(s -> s.comfort().overSeconds() == 0);
    }

    public int stars() {
      return (warm() ? 1 : 0) + (connected() ? 1 : 0) + (fresh() ? 1 : 0);
    }
  }

  public static List<Result> choices() {
    return choices(BASE);
  }

  static List<Result> choices(Conditions conditions) {
    return IntStream.rangeClosed(0, 3)
        .boxed()
        .flatMap(
            degrees ->
                Arrays.stream(Limit.values()).map(limit -> simulate(degrees, limit, conditions)))
        .toList();
  }

  static Result simulate(int degrees, Limit limit, Conditions conditions) {
    var network = conditions.network();
    var steps = new ArrayList<Step>();
    double wall = TARGET_C;
    double energy = 0;
    double bill = 0;
    for (int i = 0; i < LOAD.size(); i++) {
      double outdoor = Season.WINTER.outdoorC(i, SNAP) * conditions.weather();
      double heat = demand(network, wall, outdoor, target(i, degrees));
      if (i >= FRONT && i < RELEASE) {
        heat = Math.min(heat, limit.capW() * HeatPumpModel.performance(outdoor).cop());
      }
      if (i == LOAD.size() - 1) {
        heat = terminalHeat(network, wall, outdoor, TARGET_C, true);
      }
      var request = new HeatPumpBuilding.Request(SECONDS, Math.max(0, heat));
      var heating = HeatPumpBuilding.propagate(network, wall, outdoor, List.of(request)).getFirst();
      wall = heating.thermal().massTrajectory().terminalC();
      var comfort = ThermalComfort.assess(heating.thermal().airTrajectory(), LOWER_C, UPPER_C);
      var step = new Step(i, outdoor, heating, LOAD.get(i), WorldTime.ratePerKwh(i), comfort);
      steps.add(step);
      energy += step.kwh();
      bill += step.kwh() * step.pricePerKwh();
    }
    if (Math.abs(wall - TARGET_C) > WALL_TOLERANCE_C) {
      throw new IllegalStateException("Cannot settle wall heat by noon");
    }
    return new Result(degrees, limit, List.copyOf(steps), energy, bill);
  }

  private static double target(int index, int degrees) {
    if (index < FRONT) {
      return TARGET_C + degrees;
    }
    return index >= WorldTime.NIGHT_STEP && index < MORNING ? 19.5 : TARGET_C;
  }

  // Set the colder endpoint to target. With warm walls the air cools throughout
  // the quarter, so interpolate the terminal response instead of the initial one.
  private static double demand(ThermalNetwork network, double wall, double outdoor, double target) {
    if (wall > target) {
      return terminalHeat(network, wall, outdoor, target, false);
    }
    return (target - outdoor) / network.outdoorResistanceKPerW()
        + (target - wall) / network.massResistanceKPerW();
  }

  // The last quarter is heated:
  // interpolate the linear terminal response between idle and full capacity.
  private static double terminalHeat(
      ThermalNetwork network, double wall, double outdoor, double target, boolean restoreWall) {
    double capacity = HeatPumpModel.performance(outdoor).capacityW();
    var idle = ThermalKernel.propagate(network, wall, outdoor, 0, SECONDS);
    var full = ThermalKernel.propagate(network, wall, outdoor, capacity, SECONDS);
    double low = (restoreWall ? idle.massTrajectory() : idle.airTrajectory()).terminalC();
    double high = (restoreWall ? full.massTrajectory() : full.airTrajectory()).terminalC();
    return capacity * (target - low) / (high - low);
  }
}
