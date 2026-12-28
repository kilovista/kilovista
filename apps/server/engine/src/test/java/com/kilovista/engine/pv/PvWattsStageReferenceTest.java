// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;

import com.kilovista.engine.pv.PvWattsStageReferenceCases.DcCase;
import com.kilovista.engine.pv.PvWattsStageReferenceCases.InverterCase;
import java.time.Instant;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

class PvWattsStageReferenceTest {
  private static final double ABSOLUTE_POWER_W = 1e-9;

  private static final double RELATIVE_POWER = 1e-12;

  private static final double PRESCRIBED_HEAT_LOSS = 100;

  private static final double TEMPERATURE_ROUNDOFF_CELSIUS = 1e-12;

  private static final PvWattsStageReferenceCases.Cases REFERENCE =
      PvWattsStageReferenceCases.read();

  static Stream<DcCase> dcCases() {
    return REFERENCE.dcCases().stream();
  }

  static Stream<InverterCase> inverterCases() {
    return REFERENCE.inverterCases().stream();
  }

  @Test
  void bindsAllScalarCasesAndEquationBounds() {
    assertAll(
        "case identities",
        () ->
            assertEquals(
                List.of(
                    "stc",
                    "low-irradiance",
                    "zero-irradiance",
                    "cold",
                    "hot",
                    "reduced-profile-gamma",
                    "zero-rating",
                    "high-irradiance"),
                REFERENCE.dcCases().stream().map(DcCase::id).toList(),
                "DC case identities"),
        () ->
            assertEquals(
                List.of(
                    "zero",
                    "startup-below-threshold",
                    "low-load",
                    "quarter-load",
                    "half-load",
                    "nominal-dc-reference",
                    "clipping",
                    "high-dc-ratio"),
                REFERENCE.inverterCases().stream().map(InverterCase::id).toList(),
                "inverter case identities"),
        () ->
            assertEquals(
                new PvWattsStageReferenceCases.Tolerance(ABSOLUTE_POWER_W, RELATIVE_POWER),
                REFERENCE.dcTolerance(),
                "DC bound"),
        () ->
            assertEquals(
                new PvWattsStageReferenceCases.Tolerance(ABSOLUTE_POWER_W, RELATIVE_POWER),
                REFERENCE.inverterTolerance(),
                "inverter bound"));
  }

  @ParameterizedTest(name = "DC {0}")
  @MethodSource("dcCases")
  void matchesDcEquationAtThePrescribedCellTemperature(DcCase reference) {
    var profile =
        PvTestValues.profile(
            kind ->
                switch (kind) {
                  case HEAT_LOSS_COEFFICIENT -> parameter(kind, PRESCRIBED_HEAT_LOSS);
                  case WIND_LOSS_COEFFICIENT -> parameter(kind, 0);
                  case TEMPERATURE_COEFFICIENT -> parameter(kind, reference.gammaPerCelsius());
                  default -> PvTestValues.parameter(kind);
                });

    double ambient =
        reference.cellTemperatureCelsius() - reference.irradianceWPerM2() / PRESCRIBED_HEAT_LOSS;
    var weather = new PvWeatherSample(Instant.parse("2026-06-21T12:00:00Z"), 0, 0, 0, ambient, 0);
    var output =
        PvDcPower.evaluate(
            reference.dcRatingW(),
            profile,
            weather,
            new PvIrradiance(reference.irradianceWPerM2(), 0, 0));
    assertAll(
        reference.id() + " isolated DC stage",
        () ->
            assertEquals(
                reference.cellTemperatureCelsius(),
                output.cellTemperatureCelsius(),
                TEMPERATURE_ROUNDOFF_CELSIUS,
                "prescribed temperature"),
        () -> assertEquals(0, (output.idealPowerW() - output.powerW()), "isolated DC stage loss"),
        () ->
            assertEquals(
                reference.expectedPowerW(),
                output.powerW(),
                REFERENCE.dcTolerance().limit(reference.expectedPowerW()),
                "DC bound"));
  }

  @ParameterizedTest(name = "Inverter {0}")
  @MethodSource("inverterCases")
  void matchesInverterStartupPartLoadAndClipping(InverterCase reference) {
    var profile =
        PvTestValues.profile(
            kind ->
                kind == PvParameterKind.NOMINAL_INVERTER_EFFICIENCY
                    ? parameter(kind, reference.nominalEfficiency())
                    : PvTestValues.parameter(kind));
    double acRating = reference.dcReferenceW() * reference.nominalEfficiency();
    var equipment = equipment(acRating, acRating, profile);
    var output =
        PvAcPower.evaluate(
            equipment, new PvDcPower(25, reference.dcPowerW(), reference.dcPowerW()));
    assertAll(
        reference.id() + " isolated inverter stage",
        () -> assertEquals(0.9637, reference.referenceEfficiency(), "v5 etaRef"),
        () ->
            assertEquals(
                reference.expectedPowerW(),
                output.acPowerW(),
                REFERENCE.inverterTolerance().limit(reference.expectedPowerW()),
                "inverter bound"),
        () -> assertEquals(0, output.standbyAcPowerW(), "no reference parasitic demand"));
  }

  private static PvParameter parameter(PvParameterKind kind, double value) {
    return new PvParameter(kind, value);
  }

  private static PvEquipment equipment(
      double dcRating, double acRating, PvResolvedProfile profile) {
    return new PvEquipment(dcRating, acRating, 35, 180, profile);
  }
}
