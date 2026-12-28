// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.thermal;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class ThermalKernelTest {
  private static final String CONTEXT = "ThermalKernelTest";

  private static final ThermalNetwork NETWORK = new ThermalNetwork(10, 2, 3);

  @Test
  void matchesIndependentHalfLifeAndEnergyReference() {
    assertAll(
        "matchesIndependentHalfLifeAndEnergyReference",
        this::matchesIndependentHalfLifeAndEnergyReferenceChecks);
  }

  private void matchesIndependentHalfLifeAndEnergyReferenceChecks() {
    double seconds = 50 * StrictMath.log(2);
    var result = ThermalKernel.propagate(NETWORK, 10, 0, 0, seconds);
    assertEquals(5, result.massTrajectory().terminalC(), 1e-14, CONTEXT);
    assertEquals(2, result.airTrajectory().terminalC(), 1e-14, CONTEXT);
    assertEquals(
        250, result.massTrajectory().integralDifferenceBetween(0, 0, seconds), 1e-12, CONTEXT);
    assertEquals(
        100, result.airTrajectory().integralDifferenceBetween(0, 0, seconds), 1e-12, CONTEXT);
    assertEquals(0, result.energy().deliveredJ(), CONTEXT);
    assertEquals(50, result.energy().envelopeLossJ(), 1e-12, CONTEXT);
    assertEquals(-50, result.energy().storedChangeJ(), 1e-12, CONTEXT);
    assertEquals(0, result.energy().residualJ(), 1e-12, CONTEXT);
    assertEquals(seconds, result.massTrajectory().crossingSeconds(5).orElseThrow(), 1e-13, CONTEXT);
    assertEquals(0, result.massTrajectory().crossingSeconds(10).orElseThrow(), CONTEXT);
    assertTrue(result.massTrajectory().crossingSeconds(0).isEmpty(), CONTEXT);
    assertTrue(result.massTrajectory().crossingSeconds(4).isEmpty(), CONTEXT);
    assertTrue(result.massTrajectory().crossingSeconds(11).isEmpty(), CONTEXT);
  }

  @Test
  void equilibriumZeroDurationAndTinyStepsPreserveTheirLimits() {
    assertAll(
        "equilibriumZeroDurationAndTinyStepsPreserveTheirLimits",
        this::equilibriumZeroDurationAndTinyStepsPreserveTheirLimitsChecks);
  }

  private void equilibriumZeroDurationAndTinyStepsPreserveTheirLimitsChecks() {
    var equilibrium = ThermalKernel.propagate(NETWORK, 20, 0, 10, 100);
    assertEquals(20, equilibrium.airTrajectory().terminalC(), CONTEXT);
    assertEquals(1000, equilibrium.energy().envelopeLossJ(), CONTEXT);
    assertEquals(0, equilibrium.energy().storedChangeJ(), CONTEXT);
    assertTrue(equilibrium.airTrajectory().crossingSeconds(21).isEmpty(), CONTEXT);
    var zero = ThermalKernel.propagate(NETWORK, 10, 0, 0, 0);
    assertEquals(10, zero.massTrajectory().terminalC(), CONTEXT);
    assertEquals(0, zero.energy().residualJ(), CONTEXT);
    var tiny = ThermalKernel.propagate(NETWORK, 0, 0, 10, 1e-12);
    assertEquals(4e-13, tiny.massTrajectory().terminalC(), 1e-26, CONTEXT);
    assertEquals(
        2e-25, tiny.massTrajectory().integralDifferenceBetween(0, 0, 1e-12), 1e-38, CONTEXT);
    assertTrue(tiny.energy().storedChangeJ() > 0, CONTEXT);
    assertEquals(0, tiny.energy().residualJ(), 1e-26, CONTEXT);
    var tail = new ThermalTrajectory(0, 10, 1, 10000);
    assertEquals(10, tail.terminalC(), CONTEXT);
    assertEquals(99990, tail.integralDifferenceBetween(0, 0, 10000), 1e-10, CONTEXT);
  }

  @Test
  void equalDeliveredHeatLeavesUnequalTerminalMassAndAirJumpsAtSwitch() {
    assertAll(
        "equalDeliveredHeatLeavesUnequalTerminalMassAndAirJumpsAtSwitch",
        this::equalDeliveredHeatLeavesUnequalTerminalMassAndAirJumpsAtSwitchChecks);
  }

  private void equalDeliveredHeatLeavesUnequalTerminalMassAndAirJumpsAtSwitchChecks() {
    var building = new ThermalNetwork(36e6, .01, .0002);
    var steady = ThermalKernel.propagate(building, 20, 0, 2000, 43200);
    var early = ThermalKernel.propagate(building, 20, 0, 3000, 28800);
    var pause = ThermalKernel.propagate(building, early.massTrajectory().terminalC(), 0, 0, 14400);
    assertEquals(24 * 3.6e6, steady.energy().deliveredJ(), CONTEXT);
    assertEquals(steady.energy().deliveredJ(), early.energy().deliveredJ(), CONTEXT);
    assertNotEquals(
        steady.massTrajectory().terminalC(), pause.massTrajectory().terminalC(), CONTEXT);
    assertEquals(early.massTrajectory().terminalC(), pause.massTrajectory().initialC(), CONTEXT);
    assertTrue(early.airTrajectory().terminalC() > pause.airTrajectory().initialC(), CONTEXT);
    var sameAirDifferentMass = ThermalKernel.propagate(building, 20.6, 0, 0, 0);
    var heated = ThermalKernel.propagate(building, 20, 0, 3000, 0);
    assertEquals(
        heated.airTrajectory().initialC(),
        sameAirDifferentMass.airTrajectory().initialC(),
        1e-13,
        CONTEXT);
    assertNotEquals(
        heated.massTrajectory().initialC(),
        sameAirDifferentMass.massTrajectory().initialC(),
        CONTEXT);
  }

  @Test
  void rejectsInvalidInputsAndNonfiniteArithmetic() {
    assertAll(
        "rejectsInvalidInputsAndNonfiniteArithmetic",
        this::rejectsInvalidInputsAndNonfiniteArithmeticChecks);
  }

  private void rejectsInvalidInputsAndNonfiniteArithmeticChecks() {
    assertThrows(IllegalArgumentException.class, () -> new ThermalNetwork(0, 1, 1), CONTEXT);
    assertThrows(IllegalArgumentException.class, () -> new ThermalNetwork(1, -1, 1), CONTEXT);
    assertThrows(
        IllegalArgumentException.class, () -> new ThermalNetwork(1, 1, Double.NaN), CONTEXT);
    assertThrows(
        IllegalArgumentException.class, () -> new ThermalNetwork(Double.MAX_VALUE, 1, 1), CONTEXT);
    assertThrows(
        IllegalArgumentException.class,
        () -> ThermalKernel.propagate(NETWORK, 0, 0, Double.MAX_VALUE, 100),
        CONTEXT);
    assertThrows(
        IllegalArgumentException.class,
        () -> ThermalKernel.propagate(NETWORK, Double.NaN, 0, 0, 1),
        CONTEXT);
    assertThrows(
        IllegalArgumentException.class,
        () -> ThermalKernel.propagate(NETWORK, 0, 0, 0, -1),
        CONTEXT);
    assertThrows(
        IllegalArgumentException.class, () -> new ThermalEnergy(0, 0, 0, Double.NaN), CONTEXT);
    var trajectory = new ThermalTrajectory(0, 1, 1, 1);
    assertThrows(IllegalArgumentException.class, () -> trajectory.temperatureAt(2), CONTEXT);
    assertThrows(IllegalArgumentException.class, () -> trajectory.temperatureAt(-1), CONTEXT);
    assertThrows(
        IllegalArgumentException.class,
        () -> trajectory.integralDifferenceBetween(0, 1, 0),
        CONTEXT);
    assertThrows(
        IllegalArgumentException.class,
        () ->
            new ThermalSegment(
                trajectory, new ThermalTrajectory(0, 1, 1, 2), new ThermalEnergy(0, 0, 0, 0)),
        CONTEXT);
  }

  @Test
  void longHorizonRetainsTheFiniteDecayIntegralAndEnergyBalance() {
    assertAll(CONTEXT, this::longHorizonRetainsTheFiniteDecayIntegralAndEnergyBalanceChecks);
  }

  private void longHorizonRetainsTheFiniteDecayIntegralAndEnergyBalanceChecks() {
    var trajectory = new ThermalTrajectory(10, 0, 1, 1e18);
    assertEquals(10, trajectory.integralDifferenceBetween(0, 0, 1e18), 1e-14, CONTEXT);
    assertEquals(
        10 / StrictMath.E, trajectory.integralDifferenceBetween(0, 1, 1e18), 1e-14, CONTEXT);
    var cooling = ThermalKernel.propagate(new ThermalNetwork(1, 1, 1), 10, 0, 0, 1e18);
    assertEquals(0, cooling.massTrajectory().terminalC(), CONTEXT);
    assertEquals(10, cooling.energy().envelopeLossJ(), 1e-14, CONTEXT);
    assertEquals(-10, cooling.energy().storedChangeJ(), 1e-14, CONTEXT);
    assertEquals(0, cooling.energy().residualJ(), 1e-14, CONTEXT);
    var comfort = ThermalComfort.assess(trajectory, 0, 0);
    assertEquals(1e18, comfort.overSeconds(), CONTEXT);
    assertEquals(10, comfort.overDegreeSeconds(), 1e-14, CONTEXT);
    var cold = ThermalComfort.assess(new ThermalTrajectory(-10, 0, 1, 1e18), 0, 0);
    assertEquals(1e18, cold.underSeconds(), CONTEXT);
    assertEquals(10, cold.underDegreeSeconds(), 1e-14, CONTEXT);
  }

  @Test
  void largeInitialTemperatureRetainsEquilibriumAndReachableCrossing() {
    assertAll(CONTEXT, this::largeInitialTemperatureRetainsEquilibriumAndReachableCrossingChecks);
  }

  private void largeInitialTemperatureRetainsEquilibriumAndReachableCrossingChecks() {
    var warming = new ThermalTrajectory(-1e16, 1, 1, 100);
    double crossing = StrictMath.log(1e16);
    assertEquals(1, warming.terminalC(), 1e-14, CONTEXT);
    assertEquals(crossing, warming.crossingSeconds(0).orElseThrow(), 1e-14, CONTEXT);
    assertEquals(0, warming.temperatureAt(crossing), 1e-14, CONTEXT);
    var cooling = new ThermalTrajectory(1e16, -1, 1, 100);
    assertEquals(-1, cooling.terminalC(), 1e-14, CONTEXT);
    assertEquals(crossing, cooling.crossingSeconds(0).orElseThrow(), 1e-14, CONTEXT);
    assertTrue(warming.crossingSeconds(1).isEmpty(), CONTEXT);
    assertTrue(cooling.crossingSeconds(-1).isEmpty(), CONTEXT);
  }
}
