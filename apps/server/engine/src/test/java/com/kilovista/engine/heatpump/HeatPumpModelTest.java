// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.heatpump;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.kilovista.engine.thermal.ThermalNetwork;
import java.util.List;
import org.junit.jupiter.api.Test;

class HeatPumpModelTest {

  private static final String CONTEXT = "Synthetic heat-pump scalar reference";

  private static final ThermalNetwork NETWORK = new ThermalNetwork(36e6, .01, .0002);

  @Test
  void knotsIntermediateTemperaturesAndIdealOffMatchScalarReferences() {
    assertAll(
        CONTEXT,
        () -> {
          double[][] references = {
            {-10, 4000, 2}, {-5, 4500, 2.5}, {0, 5000, 3}, {5, 5500, 3.5}, {10, 6000, 4}
          };
          for (var reference : references) {
            var performance = HeatPumpModel.performance(reference[0]);
            assertEquals(reference[1], performance.capacityW(), CONTEXT);
            assertEquals(reference[2], performance.cop(), CONTEXT);
            var active = HeatPumpModel.operate(reference[0], 10000);
            assertEquals(reference[1], active.deliveredW(), CONTEXT);
            assertEquals(10000 - reference[1], active.unmetW(), CONTEXT);
            assertEquals(reference[1] / reference[2], active.electricW(), CONTEXT);
            var off = HeatPumpModel.operate(reference[0], 0);
            assertEquals(0, off.deliveredW(), CONTEXT);
            assertEquals(0, off.electricW(), CONTEXT);
            assertEquals(0, off.ambientW(), CONTEXT);
            assertEquals(0, off.unmetW(), CONTEXT);
          }
        });
  }

  @Test
  void invalidTemperaturesAndHeatRequestsAreRejectedInsteadOfClamped() {
    assertAll(
        CONTEXT,
        () -> {
          double[] invalid = {
            Double.NaN, Double.NEGATIVE_INFINITY, Double.POSITIVE_INFINITY, -10.000001, 10.000001
          };
          for (double value : invalid) {
            assertThrows(
                IllegalArgumentException.class, () -> HeatPumpModel.performance(value), CONTEXT);
            assertThrows(
                IllegalArgumentException.class, () -> HeatPumpModel.operate(value, 0), CONTEXT);
          }
          for (double value : new double[] {-1, Double.NaN, Double.POSITIVE_INFINITY}) {
            assertThrows(
                IllegalArgumentException.class, () -> HeatPumpModel.operate(0, value), CONTEXT);
          }
        });
  }

  @Test
  void coupledCapacityLimitUsesDeliveredHeatAndPreservesEnergyAndTime() {
    assertAll(
        CONTEXT,
        () -> {
          var steps =
              HeatPumpBuilding.propagate(
                  NETWORK,
                  20,
                  -10,
                  List.of(
                      new HeatPumpBuilding.Request(3600, 7000),
                      new HeatPumpBuilding.Request(3600, 0)));
          var first = steps.getFirst();
          assertEquals(4000, first.operation().deliveredW(), CONTEXT);
          assertEquals(3000, first.operation().unmetW(), CONTEXT);
          assertEquals(4000 * 3600, first.thermal().energy().deliveredJ(), CONTEXT);
          assertEquals(20, first.thermal().massTrajectory().initialC(), CONTEXT);
          assertEquals(
              first.thermal().massTrajectory().terminalC(),
              steps.getLast().thermal().massTrajectory().initialC(),
              CONTEXT);
          assertEquals(3600, steps.getLast().startSeconds(), CONTEXT);
          assertEquals(0, first.thermal().energy().residualJ(), 1e-6, CONTEXT);
          double equilibrium = 30;
          double expected = equilibrium + (20 - equilibrium) * StrictMath.exp(-3600.0 / 367200);
          assertEquals(expected, first.thermal().massTrajectory().terminalC(), 1e-13, CONTEXT);
        });
  }

  @Test
  void invalidRequestsEmptySchedulesAndNonadvancingTimeAreRejected() {
    assertAll(
        CONTEXT,
        () -> {
          for (double value : new double[] {0, -1, Double.NaN, Double.POSITIVE_INFINITY}) {
            assertThrows(
                IllegalArgumentException.class,
                () -> new HeatPumpBuilding.Request(value, 0),
                CONTEXT);
          }
          assertThrows(
              IllegalArgumentException.class, () -> new HeatPumpBuilding.Request(1, -1), CONTEXT);
          assertThrows(
              IllegalArgumentException.class,
              () -> HeatPumpBuilding.propagate(NETWORK, 20, 0, List.of()),
              CONTEXT);
          assertThrows(
              IllegalArgumentException.class,
              () ->
                  HeatPumpBuilding.propagate(
                      NETWORK,
                      0,
                      0,
                      List.of(
                          new HeatPumpBuilding.Request(1e20, 0),
                          new HeatPumpBuilding.Request(1, 0))),
              CONTEXT);
        });
  }
}
