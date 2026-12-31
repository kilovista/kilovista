// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.thermal;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;

class ThermalComfortTest {
  private static final String CONTEXT = "ThermalComfortTest";

  @Test
  void splitsCoolingAtBothBandCrossingsWithIndependentIntegrals() {
    assertAll(
        "splitsCoolingAtBothBandCrossingsWithIndependentIntegrals",
        this::splitsCoolingAtBothBandCrossingsWithIndependentIntegralsChecks);
  }

  private void splitsCoolingAtBothBandCrossingsWithIndependentIntegralsChecks() {
    var trajectory = new ThermalTrajectory(10, 0, 1, StrictMath.log(4));
    var comfort = ThermalComfort.assess(trajectory, 3, 5);
    assertEquals(StrictMath.log(2), comfort.overSeconds(), 1e-14, CONTEXT);
    assertEquals(StrictMath.log(1.2), comfort.underSeconds(), 1e-14, CONTEXT);
    assertEquals(5 - 5 * StrictMath.log(2), comfort.overDegreeSeconds(), 1e-14, CONTEXT);
    assertEquals(3 * StrictMath.log(1.2) - .5, comfort.underDegreeSeconds(), 1e-14, CONTEXT);
  }

  @Test
  void degreeSecondsStayNonnegativeWithinAnUlpOfACrossing() {
    // Synthetic trajectory, seed 2026. A short tail follows the crossing at 19 C.
    var cooling =
        new ThermalTrajectory(28.76044216857366, -46.66675857858993, 900, 124.71761054733804);
    var heating =
        new ThermalTrajectory(
            -cooling.initialC(),
            -cooling.equilibriumC(),
            cooling.tauSeconds(),
            cooling.durationSeconds());
    assertAll(
        () ->
            assertEquals(
                0,
                ThermalComfort.assess(cooling, 19, 100).underDegreeSeconds(),
                1e-23,
                "Negligible cooling tail"),
        () ->
            assertEquals(
                0,
                ThermalComfort.assess(heating, -100, -19).overDegreeSeconds(),
                1e-23,
                "Negligible heating tail"));
  }

  private static double degreeSeconds(ThermalComfort.Assessment a) {
    return a.underDegreeSeconds() + a.overDegreeSeconds();
  }

  @Test
  void warmingAndSegmentationPreserveComfort() {
    assertAll(
        "warmingAndSegmentationPreserveComfort", this::warmingAndSegmentationPreserveComfortChecks);
  }

  private void warmingAndSegmentationPreserveComfortChecks() {
    var trajectory = new ThermalTrajectory(0, 10, 1, StrictMath.log(4));
    var comfort = ThermalComfort.assess(trajectory, 5, 7);
    assertEquals(StrictMath.log(2), comfort.underSeconds(), 1e-14, CONTEXT);
    assertEquals(StrictMath.log(1.2), comfort.overSeconds(), 1e-14, CONTEXT);
    assertEquals(5 - 5 * StrictMath.log(2), comfort.underDegreeSeconds(), 1e-14, CONTEXT);
    double split = .8;
    var first = ThermalComfort.assess(new ThermalTrajectory(0, 10, 1, split), 5, 7);
    var second =
        ThermalComfort.assess(
            new ThermalTrajectory(
                trajectory.temperatureAt(split), 10, 1, trajectory.durationSeconds() - split),
            5,
            7);
    assertEquals(
        degreeSeconds(comfort), degreeSeconds(first) + degreeSeconds(second), 1e-14, CONTEXT);
  }

  @Test
  void constantBoundaryAndZeroDurationHaveNoViolation() {
    assertAll(
        "constantBoundaryAndZeroDurationHaveNoViolation",
        this::constantBoundaryAndZeroDurationHaveNoViolationChecks);
  }

  private void constantBoundaryAndZeroDurationHaveNoViolationChecks() {
    assertEquals(
        0,
        degreeSeconds(ThermalComfort.assess(new ThermalTrajectory(5, 5, 1, 100), 5, 5)),
        CONTEXT);
    assertEquals(
        0, degreeSeconds(ThermalComfort.assess(new ThermalTrajectory(0, 10, 1, 0), 5, 7)), CONTEXT);
    assertThrows(
        IllegalArgumentException.class,
        () -> ThermalComfort.assess(new ThermalTrajectory(0, 10, 1, 1), 7, 5),
        CONTEXT);
    assertThrows(
        IllegalArgumentException.class, () -> new ThermalComfort.Assessment(-1, 0, 0, 0), CONTEXT);
  }
}
