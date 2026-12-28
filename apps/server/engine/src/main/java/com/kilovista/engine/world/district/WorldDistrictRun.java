// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.world.Campaign;
import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.WorldDay;
import com.kilovista.engine.world.WorldEstate;
import com.kilovista.engine.world.WorldRun;
import com.kilovista.engine.world.WorldScenario;
import com.kilovista.engine.world.WorldScenario.Timers;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;

/** One day. Costs combine individual house import bills and one common block meter. */
public record WorldDistrictRun(
    WorldScenario scenario,
    WorldRun estateA,
    WorldRun estateB,
    List<WorldRun.CarResult> blockCars,
    List<Step> steps,
    double blockCost,
    double estateExportLimit) {
  public WorldDistrictRun {
    blockCars = List.copyOf(blockCars);
    steps = List.copyOf(steps);
  }

  /** District geometry fixes the house counts. The scenario supplies the seed and levers. */
  public static WorldDistrictRun simulate(WorldScenario scenario) {
    return simulate(WorldDistrict.generate(scenario.seed()), scenario);
  }

  public static WorldDistrictRun simulate(WorldDistrict district, WorldScenario scenario) {
    if (district.seed() != scenario.seed()) {
      throw new IllegalArgumentException("Expected the scenario's district seed");
    }
    var a = local(district.estateA(), scenario);
    var b = DistrictGrid.resizeB(local(district.estateB(), scenario));
    var block = BlockRun.simulate(district.block(), a.steps().getFirst().start(), scenario);
    return plan(district.estateA(), district.estateB(), a, b, block, scenario, 1);
  }

  public static WorldDistrictRun simulate(WorldScenario scenario, Season season, WorldDay day) {
    return simulate(scenario, season, day, Campaign.RIVERSIDE);
  }

  static WorldDistrictRun simulate(
      WorldScenario scenario, Season season, WorldDay day, Campaign candidate) {
    return simulate(scenario, season, day, candidate, scenario.timers(), scenario.timers());
  }

  static WorldDistrictRun simulate(
      WorldScenario scenario,
      Season season,
      WorldDay day,
      Campaign candidate,
      Timers timerA,
      Timers timerB) {
    return forecast(scenario, season, candidate, timerA, timerB).apply(day);
  }

  static java.util.function.Function<WorldDay, WorldDistrictRun> forecast(
      WorldScenario scenario, Season season, Campaign candidate, Timers timerA, Timers timerB) {
    return regional(scenario, season, candidate, candidate, timerA, timerB);
  }

  static Regional regional(
      WorldScenario scenario,
      Season season,
      Campaign candidate,
      Campaign other,
      Timers timerA,
      Timers timerB) {
    double limit = candidate.tripLimit(season);
    var district = WorldDistrict.generate(scenario.seed());
    var weather = season.forecast();
    var left = district.estateA().seasonal(season, weather, candidate);
    var right = district.estateB().seasonal(season, weather, other);
    var block = ApartmentBlock.seasonal(district.block().seed(), candidate.carShare(season));
    var a = local(left, scenario, timerA);
    var b = DistrictGrid.resizeB(local(right, scenario, timerB));
    var start = a.steps().getFirst().start();
    var forecast =
        plan(
            left,
            right,
            a,
            b,
            BlockRun.seasonal(block, start, scenario, season, weather, limit),
            scenario,
            limit);
    return new Regional(scenario, season, candidate, other, district, left, right, block, forecast);
  }

  record Regional(
      WorldScenario scenario,
      Season season,
      Campaign candidate,
      Campaign other,
      WorldDistrict district,
      WorldEstate left,
      WorldEstate right,
      ApartmentBlock block,
      WorldDistrictRun forecast)
      implements java.util.function.Function<WorldDay, WorldDistrictRun> {
    BlockRun parking(WorldDay day) {
      return BlockRun.seasonal(
          block,
          forecast.estateA().steps().getFirst().start(),
          scenario,
          season,
          day,
          candidate.tripLimit(season));
    }

    @Override
    public WorldDistrictRun apply(WorldDay day) {
      var actualA =
          forecast
              .estateA()
              .replay(district.estateA().seasonal(season, day, candidate), season, day);
      var actualB =
          forecast.estateB().replay(district.estateB().seasonal(season, day, other), season, day);
      return connect(
          scenario, actualA, DistrictGrid.resizeB(actualB), parking(day), candidate.reverseLimit());
    }
  }

  private static WorldDistrictRun plan(
      WorldEstate first,
      WorldEstate second,
      WorldRun a,
      WorldRun b,
      BlockRun block,
      WorldScenario scenario,
      double limit) {
    // First fill each transformer and the block independently. The upstream pass sees
    // block parking as fixed demand and can move only the two estates' night cars.
    boolean moveA = a.scenario().timers() == Timers.COORDINATED;
    boolean moveB = b.scenario().timers() == Timers.COORDINATED;
    if ((moveA || moveB) && scenario.nightShare() > 0) {
      var left = new DistrictDispatch(first, a, limit);
      var right = new DistrictDispatch(second, b, limit);
      DistrictDispatch.coordinate(left, right, block, moveA, moveB);
      return connect(
          scenario,
          left.finish(WorldDistrict.TRANSFORMER_A_KVA),
          right.finish(WorldDistrict.TRANSFORMER_B_KVA),
          block,
          1);
    }
    return connect(scenario, a, b, block, 1);
  }

  private static WorldDistrictRun connect(
      WorldScenario scenario, WorldRun a, WorldRun b, BlockRun block, double exportLimit) {
    var steps = new ArrayList<Step>();
    for (int i = 0; i < a.steps().size(); i++) {
      steps.add(DistrictGrid.connect(a.steps().get(i), b.steps().get(i), block.steps().get(i)));
    }
    return new WorldDistrictRun(scenario, a, b, block.cars(), steps, block.cost(), exportLimit);
  }

  private static WorldRun local(WorldEstate estate, WorldScenario scenario) {
    return local(estate, scenario, scenario.timers());
  }

  private static WorldRun local(WorldEstate estate, WorldScenario scenario, Timers timers) {
    return WorldRun.simulate(
        estate,
        new WorldScenario(
            estate.seed(),
            estate.houses().size(),
            scenario.nightShare(),
            timers,
            scenario.batteryShare()));
  }

  public enum Site {
    SUBSTATION,
    A,
    B,
    BLOCK
  }

  public record Peak(
      Instant start, double ratio, boolean export, Site site, double relativeLoading) {}

  private Peak reading(Site site, Step step) {
    return switch (site) {
      case SUBSTATION ->
          new Peak(
              step.start(),
              step.substationRatio(),
              step.substationW() < 0,
              site,
              step.substationRatio());
      case A -> transformer(site, step.estateA());
      case B -> transformer(site, step.estateB());
      case BLOCK ->
          new Peak(
              step.start(),
              step.block().connectionRatio(),
              step.block().connectionW() < 0,
              site,
              step.block().connectionRatio());
    };
  }

  private Peak transformer(Site site, WorldRun.Step step) {
    boolean export = step.transformerW() < 0;
    double ratio = step.transformerRatio();
    return new Peak(step.start(), ratio, export, site, export ? ratio / estateExportLimit : ratio);
  }

  Stream<Peak> readings(Site site) {
    return steps.stream().map(step -> reading(site, step));
  }

  /** Compare both directions before choosing the worst interval. One means at the limit. */
  public double worstRelativeLoading(Site site) {
    return readings(site).mapToDouble(Peak::relativeLoading).max().orElseThrow();
  }

  public double worstRelativeLoading() {
    return Stream.of(Site.values()).mapToDouble(this::worstRelativeLoading).max().orElseThrow();
  }

  public double cost() {
    return estateA.estateCost() + estateB.estateCost() + blockCost;
  }

  public long carsReady() {
    return Stream.of(estateA.cars(), estateB.cars(), blockCars)
        .flatMap(List::stream)
        .filter(WorldRun.CarResult::ready)
        .count();
  }

  public record Step(
      Instant start,
      double substationRatio,
      double substationW,
      WorldRun.Step estateA,
      WorldRun.Step estateB,
      BlockStep block) {}

  public record BlockStep(
      List<Double> floorGroupsW, double heatPumpW, double pvW, double chargingW) {
    public BlockStep {
      floorGroupsW = List.copyOf(floorGroupsW);
    }

    public double baseW() {
      return floorGroupsW.stream().mapToDouble(Double::doubleValue).sum();
    }

    public double connectionW() {
      return baseW() + heatPumpW + chargingW - pvW;
    }

    public double connectionRatio() {
      return Math.abs(connectionW()) / (1000 * WorldDistrict.BLOCK_LIMIT_KW);
    }
  }
}
