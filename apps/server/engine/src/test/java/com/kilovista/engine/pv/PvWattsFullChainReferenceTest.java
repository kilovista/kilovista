// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.kilovista.engine.pv.PvWattsFullChainReferenceCases.Case;
import com.kilovista.engine.pv.PvWattsFullChainReferenceCases.Values;
import java.util.Objects;
import java.util.stream.Stream;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

class PvWattsFullChainReferenceTest {
  static Stream<Case> cases() {
    return PvWattsFullChainReferenceCases.read().stream();
  }

  @ParameterizedTest(name = "{index}: {0}")
  @MethodSource("cases")
  void matchesPvlibAtMinuteMidpoints(Case evidence) {
    Assertions.assertAll(evidence.id(), () -> compareChain(evidence));
  }

  private static void compareChain(Case evidence) {
    var equipment = evidence.equipment();
    double dcEnergy = 0;
    double acEnergy = 0;
    var start = evidence.start();
    for (var sample : evidence.samples()) {
      assertEquals(start, sample.start(), "Contiguous weather");
      var sun =
          PvSpaGeometry.evaluate(
              evidence.site(), start.plusSeconds(30), equipment.resolvedProfile().deltaT());
      var light = PvIrradiance.project(sun, equipment, sample.weather());
      var dc = PvDcPower.evaluate(equipment, sample.weather(), light);
      var ac = PvAcPower.evaluate(equipment, dc);
      var actual =
          new Values(light.totalWPerM2(), dc.cellTemperatureCelsius(), dc.powerW(), ac.acPowerW());
      for (String key : PvWattsFullChainReferenceCases.METRICS) {
        assertEquals(
            metric(sample.expected(), key),
            metric(actual, key),
            allowance(evidence, key, 1.0 / 60),
            sample.start() + " " + key);
      }
      dcEnergy += actual.dc() * (1.0 / 60);
      acEnergy += actual.ac() * (1.0 / 60);
      start = sample.end();
    }
    double hours = evidence.samples().size() / 60.0;
    assertEquals(
        Objects.requireNonNull(evidence.energies().get("dcEnergyWh")),
        dcEnergy,
        allowance(evidence, "dcIntervalWh", hours),
        "DC energy");
    assertEquals(
        Objects.requireNonNull(evidence.energies().get("acEnergyWh")),
        acEnergy,
        allowance(evidence, "acIntervalWh", hours),
        "AC energy");
  }

  private static double metric(Values values, String metric) {
    return switch (metric) {
      case "dcIntervalWh" -> values.dc() / 60;
      case "acIntervalWh" -> values.ac() / 60;
      default -> values.metric(metric);
    };
  }

  private static double allowance(Case evidence, String metric, double hours) {
    return switch (metric) {
      case "dcIntervalWh" -> Objects.requireNonNull(evidence.allowances().get("dc")) * hours;
      case "acIntervalWh" -> Objects.requireNonNull(evidence.allowances().get("ac")) * hours;
      default -> Objects.requireNonNull(evidence.allowances().get(metric));
    };
  }
}
