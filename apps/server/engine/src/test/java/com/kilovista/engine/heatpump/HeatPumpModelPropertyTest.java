// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.heatpump;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.RandomCases;
import com.kilovista.engine.RandomCases.DoubleRange;

@SuppressWarnings("PMD.TestClassWithoutTestCases")
class HeatPumpModelPropertyTest {
  private static final long REPLAY_SEED = 2026102407L;

  @RandomCases(tries = 300, seed = REPLAY_SEED)
  void conservationClippingAndIdealModulationHoldAcrossMap(
      @DoubleRange(min = -10, max = 10) double outdoor,
      @DoubleRange(min = 0, max = 10000) double request) {
    var operation = HeatPumpModel.operate(outdoor, request);
    String replay = "seed=" + REPLAY_SEED + ", outdoor=" + outdoor + ", request=" + request;
    assertEquals(request, operation.deliveredW() + operation.unmetW(), 1e-10, replay);
    assertEquals(
        operation.deliveredW(), operation.electricW() + operation.ambientW(), 1e-10, replay);
    assertTrue(operation.deliveredW() <= HeatPumpModel.performance(outdoor).capacityW(), replay);
    var half = HeatPumpModel.operate(outdoor, operation.deliveredW() / 2);
    assertEquals(operation.electricW() / 2, half.electricW(), 1e-10, replay);
  }
}
