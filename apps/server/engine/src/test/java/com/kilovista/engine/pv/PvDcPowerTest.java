// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class PvDcPowerTest {
  private static final double TOLERANCE = 1e-9;

  private static final long SEED = 0xDCFA1A2026L;

  private static PvEquipment equipment(double rating, Map<PvParameterKind, Double> values) {
    return new PvEquipment(
        rating,
        rating,
        35,
        180,
        PvTestValues.profile(
            kind ->
                values.containsKey(kind)
                    ? new PvParameter(kind, values.get(kind))
                    : PvTestValues.parameter(kind)));
  }

  private static PvDcPower evaluate(
      double ambient, double wind, double irradiance, Map<PvParameterKind, Double> values) {
    return PvDcPower.evaluate(
        equipment(5000, values), weather(ambient, wind), new PvIrradiance(irradiance, 0, 0));
  }

  private static PvWeatherSample weather(double ambient, double wind) {
    return new PvWeatherSample(Instant.parse("2026-06-21T12:00:00Z"), 0, 0, 0, ambient, wind);
  }

  @Test
  void matchesIndependentThermalAndCompoundedLossArithmetic() {
    var plain = evaluate(20, 3, 800, Map.of(PvParameterKind.WIND_LOSS_COEFFICIENT, 5.0));
    var loss =
        evaluate(
            20,
            3,
            800,
            Map.of(
                PvParameterKind.WIND_LOSS_COEFFICIENT,
                5.0,
                PvParameterKind.OTHER_DC_LOSS,
                .1,
                PvParameterKind.SOILING_LOSS,
                .2,
                PvParameterKind.SHADING_LOSS,
                .3,
                PvParameterKind.SNOW_LOSS,
                .4));
    assertAll(
        "independent arithmetic",
        () -> assertEquals(40, plain.cellTemperatureCelsius(), TOLERANCE, "Faiman temperature"),
        () -> assertEquals(3760, plain.idealPowerW(), TOLERANCE, "temperature-corrected DC"),
        () -> assertEquals(plain.idealPowerW(), plain.powerW(), "no aggregate fallback loss"),
        () ->
            assertEquals(
                plain.cellTemperatureCelsius(),
                loss.cellTemperatureCelsius(),
                "losses do not cool modules"),
        () -> assertEquals(plain.idealPowerW(), loss.idealPowerW(), "losses follow ideal DC"),
        () -> assertEquals(1137.024, loss.powerW(), TOLERANCE, "four retained fractions"),
        () ->
            assertEquals(
                2622.976, (loss.idealPowerW() - loss.powerW()), TOLERANCE, "DC loss difference"));
  }

  @Test
  void matchesStcColdAndHotCorrection() {
    var coefficients = Map.of(PvParameterKind.WIND_LOSS_COEFFICIENT, 0.0);
    var stc = evaluate(-15, 0, 1000, coefficients);
    var cold = evaluate(-40, 0, 1000, coefficients);
    var hot =
        evaluate(
            65,
            0,
            1000,
            Map.of(
                PvParameterKind.HEAT_LOSS_COEFFICIENT,
                1.0,
                PvParameterKind.WIND_LOSS_COEFFICIENT,
                0.0));
    var neutral = evaluate(65, 0, 1000, Map.of(PvParameterKind.TEMPERATURE_COEFFICIENT, 0.0));
    assertAll(
        "temperature corrections",
        () -> assertEquals(25, stc.cellTemperatureCelsius(), "STC cell temperature"),
        () -> assertEquals(5000, stc.powerW(), "STC rated power"),
        () -> assertEquals(5500, cold.powerW(), "cold output may exceed rating"),
        () -> assertEquals(0, hot.idealPowerW(), "negative thermal factor clamps to zero"),
        () -> assertEquals(5000, neutral.powerW(), "zero gamma removes temperature correction"));
  }

  @Test
  void windAndHeatCoefficientsCoolWithoutChangingIncidentIrradiance() {
    var still = evaluate(20, 0, 800, Map.of());
    var windy = evaluate(20, 5, 800, Map.of());
    var greaterHeat = evaluate(20, 0, 800, Map.of(PvParameterKind.HEAT_LOSS_COEFFICIENT, 50.0));
    var greaterWind = evaluate(20, 5, 800, Map.of(PvParameterKind.WIND_LOSS_COEFFICIENT, 20.0));
    assertAll(
        "cooling monotonicity",
        () ->
            assertTrue(
                windy.cellTemperatureCelsius() < still.cellTemperatureCelsius(),
                "wind cools cells"),
        () -> assertTrue(windy.powerW() > still.powerW(), "negative gamma rewards cooling"),
        () ->
            assertTrue(
                greaterHeat.cellTemperatureCelsius() < still.cellTemperatureCelsius(),
                "greater still-air heat loss cools cells"),
        () ->
            assertTrue(
                greaterWind.cellTemperatureCelsius() < windy.cellTemperatureCelsius(),
                "greater wind coefficient cools cells"));
  }

  @ParameterizedTest
  @ValueSource(strings = {"OTHER_DC_LOSS", "SOILING_LOSS", "SHADING_LOSS", "SNOW_LOSS"})
  void completeIndividualLossRemovesAllDc(String name) {
    var output = evaluate(20, 2, 800, Map.of(PvParameterKind.valueOf(name), 1.0));
    assertAll(
        name,
        () -> assertEquals(0, output.powerW(), "complete factor removes output"),
        () ->
            assertEquals(
                output.idealPowerW(),
                (output.idealPowerW() - output.powerW()),
                "complete factor accounts for ideal output"));
  }

  @Test
  void darkArrayHasNoDcFlows() {
    var zero = evaluate(20, 2, 0, Map.of());
    assertAll(
        "zero flows",
        () -> assertEquals(20, zero.cellTemperatureCelsius(), "dark cell is at ambient"),
        () -> assertEquals(0, zero.powerW(), "dark power"));
  }

  @Test
  void admitsExtremeFiniteThermalValuesAndColdPower() {
    var hottest =
        PvDcPower.evaluate(
            equipment(
                1000000,
                Map.of(
                    PvParameterKind.HEAT_LOSS_COEFFICIENT,
                    1.0,
                    PvParameterKind.WIND_LOSS_COEFFICIENT,
                    0.0)),
            weather(65, 0),
            new PvIrradiance(2000, 2000, 1000));
    var coldest =
        PvDcPower.evaluate(
            equipment(
                1000000,
                Map.of(
                    PvParameterKind.HEAT_LOSS_COEFFICIENT,
                    100.0,
                    PvParameterKind.WIND_LOSS_COEFFICIENT,
                    30.0,
                    PvParameterKind.TEMPERATURE_COEFFICIENT,
                    -.01)),
            weather(-90, 75),
            new PvIrradiance(2000, 2000, 1000));
    assertAll(
        "typed extremes",
        () -> assertEquals(5065, hottest.cellTemperatureCelsius(), "largest admitted heating"),
        () -> assertEquals(0, hottest.powerW(), "hot correction clamps"),
        () -> assertTrue(coldest.powerW() > 1000000, "cold DC is not AC clipped"),
        () -> assertTrue(Double.isFinite(coldest.powerW()), "cold extreme remains finite"));
  }

  @Test
  void keepsTemperatureAndPowerWithinSeededBounds() {
    var random = new Random(SEED);
    for (int iteration = 0; iteration < 500; iteration++) {
      String replay = "seed=" + SEED + ", iteration=" + iteration;
      var output =
          PvDcPower.evaluate(
              equipment(
                  1 + random.nextDouble() * 999999,
                  Map.of(
                      PvParameterKind.HEAT_LOSS_COEFFICIENT,
                      1 + random.nextDouble() * 99,
                      PvParameterKind.WIND_LOSS_COEFFICIENT,
                      random.nextDouble() * 30,
                      PvParameterKind.TEMPERATURE_COEFFICIENT,
                      -random.nextDouble() * .01,
                      PvParameterKind.OTHER_DC_LOSS,
                      random.nextDouble(),
                      PvParameterKind.SOILING_LOSS,
                      random.nextDouble(),
                      PvParameterKind.SHADING_LOSS,
                      random.nextDouble(),
                      PvParameterKind.SNOW_LOSS,
                      random.nextDouble())),
              weather(-90 + random.nextDouble() * 155, random.nextDouble() * 75),
              new PvIrradiance(
                  random.nextDouble() * 2000,
                  random.nextDouble() * 2000,
                  random.nextDouble() * 1000));
      assertAll(
          replay,
          () -> assertTrue(Double.isFinite(output.cellTemperatureCelsius()), replay + " finite T"),
          () ->
              assertTrue(
                  output.cellTemperatureCelsius() >= -90 && output.cellTemperatureCelsius() <= 5065,
                  replay + " thermal bounds"),
          () ->
              assertTrue(
                  output.powerW() >= 0 && output.powerW() <= output.idealPowerW(),
                  replay + " retained bounds"),
          () -> assertTrue(output.idealPowerW() <= 10750000, replay + " finite DC bound"));
    }
  }

  @ParameterizedTest
  @ValueSource(doubles = {Double.NaN, Double.POSITIVE_INFINITY, Double.NEGATIVE_INFINITY})
  void rejectsNonfiniteRecordValues(double invalid) {
    assertAll(
        "nonfinite record",
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> new PvDcPower(invalid, 0, 0),
                "finite temperature required"),
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> new PvDcPower(25, invalid, 0),
                "finite ideal required"),
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> new PvDcPower(25, 1, invalid),
                "finite retained required"));
  }

  @Test
  void rejectsNegativeOrExcessPower() {
    assertAll(
        "record ordering",
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> new PvDcPower(25, -1, 0),
                "nonnegative ideal required"),
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> new PvDcPower(25, 1, -1),
                "nonnegative retained required"),
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> new PvDcPower(25, 1, 2),
                "retained cannot exceed ideal"));
  }

  @Test
  @SuppressWarnings("NullAway")
  void rejectsNullInputs() {
    var array = equipment(5000, Map.of());
    var sample = weather(20, 2);
    var incident = new PvIrradiance(800, 0, 0);
    assertAll(
        "null inputs",
        () ->
            assertThrows(
                NullPointerException.class,
                () -> PvDcPower.evaluate(null, sample, incident),
                "equipment required"),
        () ->
            assertThrows(
                NullPointerException.class,
                () -> PvDcPower.evaluate(array, null, incident),
                "weather required"),
        () ->
            assertThrows(
                NullPointerException.class,
                () -> PvDcPower.evaluate(array, sample, null),
                "irradiance required"));
  }
}
