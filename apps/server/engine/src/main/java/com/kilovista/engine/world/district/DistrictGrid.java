// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.world.WorldPower;
import com.kilovista.engine.world.WorldRun;
import com.kilovista.engine.world.WorldRun.Step;
import com.kilovista.engine.world.district.WorldDistrictRun.BlockStep;

/**
 * Compose the two lossless radial solves at their roots. Only base loads draw reactive power. Sum
 * active and reactive components before taking the magnitude at the common bus.
 */
final class DistrictGrid {
  private DistrictGrid() {}

  static WorldDistrictRun.Step connect(Step a, Step b, BlockStep c) {
    double net = a.transformerW() + b.transformerW() + c.connectionW();
    double base = baseW(a) + baseW(b) + c.baseW();
    double ratio = WorldPower.transformerVa(net, base) / (1000 * WorldDistrict.SUBSTATION_KVA);
    return new WorldDistrictRun.Step(a.start(), ratio, net, a, b, c);
  }

  static double baseW(Step step) {
    return step.houses().stream().mapToDouble(house -> house.power().baseW()).sum();
  }

  /** Changing the nameplate leaves nominal-current feeder and service readings unchanged. */
  static WorldRun resizeB(WorldRun run) {
    var steps =
        run.steps().stream()
            .map(
                step ->
                    new Step(
                        step.start(),
                        scaled(step.transformerRatio()),
                        step.transformerW(),
                        step.feederRatios(),
                        step.houses()))
            .toList();
    return new WorldRun(
        run.scenario(),
        steps,
        run.cars(),
        run.dayRateFallbacks(),
        resize(run.eveningPeak()),
        resize(run.nightPeak()),
        run.houseCost(),
        run.estateCost());
  }

  private static WorldRun.Peak resize(WorldRun.Peak peak) {
    return new WorldRun.Peak(peak.start(), scaled(peak.ratio()));
  }

  private static double scaled(double ratio) {
    return ratio * WorldDistrict.TRANSFORMER_A_KVA / WorldDistrict.TRANSFORMER_B_KVA;
  }
}
