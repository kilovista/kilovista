// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.thermal;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.RandomCases;
import com.kilovista.engine.RandomCases.DoubleRange;
import org.junit.jupiter.api.Test;

class ThermalKernelPropertyTest {
  private static final long REPLAY_SEED = 2026102406L;

  @Test
  void authoredSyntheticBuildingPassesMetamorphicChecks() {
    assertAll(
        "authored synthetic building",
        () -> conservesComposesTranslatesAndScales(36e6, .01, 0, 20, 3000, 28800));
  }

  @RandomCases(tries = 300, seed = REPLAY_SEED)
  void conservesComposesTranslatesAndScales(
      @DoubleRange(min = 1e5, max = 1e8) double capacity,
      @DoubleRange(min = .001, max = .1) double resistance,
      @DoubleRange(min = -30, max = 40) double outdoor,
      @DoubleRange(min = 0, max = 40) double initial,
      @DoubleRange(min = -5000, max = 10000) double heat,
      @DoubleRange(min = .01, max = 1e6) double seconds) {
    var network = new ThermalNetwork(capacity, resistance, resistance / 10);
    var whole = ThermalKernel.propagate(network, initial, outdoor, heat, seconds);
    var first = ThermalKernel.propagate(network, initial, outdoor, heat, seconds * .3);
    var second =
        ThermalKernel.propagate(
            network, first.massTrajectory().terminalC(), outdoor, heat, seconds - seconds * .3);
    String replay = "seed=" + REPLAY_SEED + ", inputs=" + network + ", seconds=" + seconds;
    assertEquals(whole, ThermalKernel.propagate(network, initial, outdoor, heat, seconds), replay);
    assertEquals(
        whole.massTrajectory().terminalC(), second.massTrajectory().terminalC(), 1e-10, replay);
    double energyTolerance = 1e-5 + 1e-12 * Math.abs(heat * seconds);
    assertEquals(0, whole.energy().residualJ(), energyTolerance, replay);
    assertEquals(
        whole.energy().envelopeLossJ(),
        first.energy().envelopeLossJ() + second.energy().envelopeLossJ(),
        energyTolerance,
        replay);
    var translated = ThermalKernel.propagate(network, initial + 100, outdoor + 100, heat, seconds);
    assertEquals(
        whole.massTrajectory().terminalC() + 100,
        translated.massTrajectory().terminalC(),
        1e-10,
        replay);
    var scaled =
        ThermalKernel.propagate(
            new ThermalNetwork(capacity * 2, resistance / 2, resistance / 20),
            initial,
            outdoor,
            heat * 2,
            seconds);
    assertEquals(
        whole.massTrajectory().terminalC(), scaled.massTrajectory().terminalC(), 1e-10, replay);
    assertEquals(
        whole.energy().storedChangeJ() * 2,
        scaled.energy().storedChangeJ(),
        energyTolerance,
        replay);
    double terminal = whole.massTrajectory().terminalC();
    double equilibrium = whole.massTrajectory().equilibriumC();
    assertTrue(terminal >= Math.min(initial, equilibrium) - 1e-10, replay);
    assertTrue(terminal <= Math.max(initial, equilibrium) + 1e-10, replay);
  }
}
