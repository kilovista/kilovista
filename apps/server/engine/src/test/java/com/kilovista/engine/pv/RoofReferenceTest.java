// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.List;
import org.junit.jupiter.api.Test;

/** Reproduce with tools/validation/reproduce-pvwatts-v5.py --roof-checks (pvlib 0.14.0). */
class RoofReferenceTest {
  private record Expected(
      String id,
      double delta,
      double poa,
      double temperature,
      double dc,
      double ac,
      double standby) {}

  private static final List<Expected> CHECKS =
      List.of(
          new Expected(
              "daylight-open-rack",
              75.35662382812495,
              889.6864569570216,
              45.35150003125616,
              4611.801797900797,
              4432.347824766416,
              0),
          new Expected("night", 75.66698170312496, 0, 5, 0, 0, 7),
          new Expected(
              "low-load-daylight",
              75.35662382812495,
              3.8566649711803986,
              20.10989516741868,
              22.18885697638131,
              0,
              7));

  @Test
  void calendarLossesAndStandbyMatchTheIndependentChain() {
    var profile =
        PvTestValues.profile(
            kind ->
                switch (kind) {
                  case OTHER_DC_LOSS -> new PvParameter(kind, .05);
                  case SOILING_LOSS -> new PvParameter(kind, .01);
                  case STANDBY_POWER -> new PvParameter(kind, 7);
                  default -> PvTestValues.parameter(kind);
                });
    var reference = PvWattsFullChainReferenceCases.read();
    for (int i = 0; i < CHECKS.size(); i++) {
      var expected = CHECKS.get(i);
      var source = reference.get(i);
      var sample = source.samples().getFirst();
      var equipment = source.equipment();
      var roof =
          new PvEquipment(
              equipment.dcRatingW(),
              equipment.acRatingW(),
              equipment.tiltDegrees(),
              equipment.azimuthDegrees(),
              profile);
      var middle = sample.start().plusSeconds(30);
      var sun = PvSpaGeometry.evaluate(source.site(), middle, profile.deltaT());
      var light = PvIrradiance.project(sun, roof, sample.weather());
      var dc = PvDcPower.evaluate(roof, sample.weather(), light);
      var ac = PvAcPower.evaluate(roof, dc);
      assertAll(
          expected.id(),
          () -> assertEquals(expected.id(), source.id(), "Reference order"),
          () ->
              assertEquals(
                  expected.delta(),
                  PvDeltaTEvaluator.seconds(profile.deltaT(), middle),
                  1e-12,
                  "UTC month"),
          () -> assertEquals(expected.poa(), light.totalWPerM2(), 1e-7, "Irradiance"),
          () -> assertEquals(expected.temperature(), dc.cellTemperatureCelsius(), 1e-8, "Wind"),
          () -> assertEquals(expected.dc(), dc.powerW(), 1e-6, "After DC losses"),
          () -> assertEquals(expected.ac(), ac.acPowerW(), 1e-6, "Inverter"),
          () -> assertEquals(expected.standby(), ac.standbyAcPowerW(), "Parasitic demand"));
    }
  }
}
