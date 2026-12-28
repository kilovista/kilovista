// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import java.util.Random;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

@SuppressWarnings({
  "PMD.UnitTestAssertionsShouldIncludeMessage",
  "PMD.UnitTestContainsTooManyAsserts"
})
class PvAcPowerTest {
  private static final double TOLERANCE = 1e-9;

  private static PvEquipment equipment(
      double dcRating, double acRating, double nominalEfficiency, double standby) {
    return new PvEquipment(
        dcRating,
        acRating,
        35,
        180,
        PvTestValues.profile(
            kind ->
                switch (kind) {
                  case NOMINAL_INVERTER_EFFICIENCY -> new PvParameter(kind, nominalEfficiency);
                  case STANDBY_POWER -> new PvParameter(kind, standby);
                  default -> PvTestValues.parameter(kind);
                }));
  }

  private static PvDcPower dc(double power) {
    return new PvDcPower(25, power, power);
  }

  @ParameterizedTest
  @MethodSource("partLoadCases")
  void matchesIndependentDecimalPartLoadCalculations(
      double load, double expectedAc, double expectedClipped, double expectedLoss) {
    double input = load * (1000 / 0.96);
    var output = PvAcPower.evaluate(equipment(1000, 1000, 0.96, 15), dc(input));
    assertEquals(expectedAc, output.acPowerW(), TOLERANCE);
    assertEquals(expectedClipped, output.clippedAcPowerW(), TOLERANCE);
    assertEquals(expectedLoss, output.inverterConversionLossPowerW(), TOLERANCE);
    assertEquals(0, output.standbyAcPowerW());
    assertEquals(
        input,
        output.acPowerW() + output.clippedAcPowerW() + output.inverterConversionLossPowerW(),
        TOLERANCE);
  }

  static Stream<Arguments> partLoadCases() {
    return Stream.of(
        Arguments.of(0.1, 96.0029054685068, 0, 8.16376119815987),
        Arguments.of(1, 1000, 0, 41.666666666666664),
        Arguments.of(2, 1000, 972.5018159178168, 110.83151741551659));
  }

  @Test
  void zeroDcProducesOnlyTheExplicitStandbyDemand() {
    var output = PvAcPower.evaluate(equipment(1000, 1000, 0.96, 15), dc(0));
    assertEquals(new PvAcPower(0, 0, 0, 15), output);
    assertEquals(
        new PvAcPower(0, 0, 0, 0), PvAcPower.evaluate(equipment(1000, 1000, 0.96, 0), dc(0)));
  }

  @Test
  void lowInputLossDoesNotBecomeNegativeGenerationOrSubtractStandby() {
    assertEquals(
        new PvAcPower(0, 0, 1, 15), PvAcPower.evaluate(equipment(1000, 1000, 0.96, 15), dc(1)));
  }

  @Test
  void inverterReferenceUsesAcRatingAndEfficiencyInsteadOfArrayRating() {
    var smallerArray = PvAcPower.evaluate(equipment(500, 1000, 0.96, 0), dc(1000));
    var largerArray = PvAcPower.evaluate(equipment(2000, 1000, 0.96, 0), dc(1000));
    assertEquals(smallerArray, largerArray);
  }

  @Test
  void capsAvailablePowerAtDcEvenAtTheEfficiencyUpperBound() {
    var output = PvAcPower.evaluate(equipment(1000, 1000, 1, 0), dc(500));
    assertEquals(new PvAcPower(500, 0, 0, 0), output);
  }

  @ParameterizedTest
  @MethodSource("parameterBounds")
  void respectsRatingsAndStandbyAtAdmittedParameterExtremes(
      double dcRating, double acRating, double efficiency) {
    var array = equipment(dcRating, acRating, efficiency, acRating);
    double input = 2 * acRating / efficiency;
    var generating = PvAcPower.evaluate(array, dc(input));
    assertEquals(acRating, generating.acPowerW(), TOLERANCE);
    assertEquals(0, generating.standbyAcPowerW());
    assertEquals(
        input,
        generating.acPowerW()
            + generating.clippedAcPowerW()
            + generating.inverterConversionLossPowerW(),
        TOLERANCE);
    assertEquals(new PvAcPower(0, 0, 0, acRating), PvAcPower.evaluate(array, dc(0)));
  }

  static Stream<Arguments> parameterBounds() {
    return Stream.of(
        Arguments.of(1, 1, 0.8),
        Arguments.of(2, 1, 1),
        Arguments.of(1, 10, 0.8),
        Arguments.of(1000000, 500000, 0.8),
        Arguments.of(100000, 1000000, 1),
        Arguments.of(1000000, 1000000, 1));
  }

  @Test
  void rejectsNonfiniteIntermediateInsteadOfClampingOverflowToZero() {
    assertThrows(
        IllegalArgumentException.class,
        () -> PvAcPower.evaluate(equipment(1000, 1000, 0.96, 0), dc(1e308)));
  }

  @Test
  void composesGeometryIrradianceDcAndAcWithSeparateLossAccounting() {
    long seed = 2026092702L;
    var random = new Random(seed);
    var site = new PvSite(52, 21, 100);
    var mode = new PvDeltaT.EspenakMeeus2007();
    Instant start = Instant.parse("2026-06-21T12:00:00Z");
    for (int i = 0; i < 1000; i++) {
      String replay = "Replay seed: " + seed + ", iteration: " + i;
      var array = equipment(5000, 5000, 0.8 + random.nextDouble() * 0.2, 50);
      var weather =
          new PvWeatherSample(
              start.plusSeconds(i * 60L),
              random.nextDouble() * 2000,
              random.nextDouble() * 2000,
              random.nextDouble() * 2000,
              -90 + random.nextDouble() * 155,
              random.nextDouble() * 75);
      var sun = PvSpaGeometry.evaluate(site, weather.instant().plusSeconds(30), mode);
      var irradiance = PvIrradiance.project(sun, array, weather);
      var dc = PvDcPower.evaluate(array, weather, irradiance);
      var output = PvAcPower.evaluate(array, dc);
      assertTrue(Double.isFinite(output.acPowerW()), replay);
      assertTrue(output.acPowerW() >= 0 && output.acPowerW() <= array.acRatingW(), replay);
      assertTrue(
          output.clippedAcPowerW() >= 0 && output.inverterConversionLossPowerW() >= 0, replay);
      assertEquals(
          dc.idealPowerW(),
          (dc.idealPowerW() - dc.powerW())
              + output.acPowerW()
              + output.clippedAcPowerW()
              + output.inverterConversionLossPowerW(),
          1e-8,
          replay);
      assertEquals(output.acPowerW() == 0 ? 50 : 0, output.standbyAcPowerW(), replay);
    }
  }

  @Test
  @SuppressWarnings("NullAway")
  void rejectsMissingInputsAndInvalidOutputValues() {
    assertThrows(NullPointerException.class, () -> PvAcPower.evaluate(null, dc(0)));
    assertThrows(
        NullPointerException.class, () -> PvAcPower.evaluate(equipment(1000, 1000, 0.96, 0), null));
    assertThrows(IllegalArgumentException.class, () -> new PvAcPower(Double.NaN, 0, 0, 0));
    assertThrows(IllegalArgumentException.class, () -> new PvAcPower(0, -1, 0, 0));
    assertThrows(
        IllegalArgumentException.class, () -> new PvAcPower(0, 0, Double.POSITIVE_INFINITY, 0));
    assertThrows(IllegalArgumentException.class, () -> new PvAcPower(0, 0, 0, -1));
  }
}
