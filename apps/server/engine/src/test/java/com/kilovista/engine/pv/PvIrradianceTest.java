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
import org.junit.jupiter.params.provider.ValueSource;

@SuppressWarnings({
  "PMD.UnitTestAssertionsShouldIncludeMessage",
  "PMD.UnitTestContainsTooManyAsserts"
})
class PvIrradianceTest {
  private static final double TOLERANCE = 1e-10;

  private static PvEquipment equipment(double tilt, double azimuth, double albedo) {
    return new PvEquipment(
        5000,
        5000,
        tilt,
        azimuth,
        PvTestValues.profile(
            kind ->
                kind == PvParameterKind.GROUND_ALBEDO
                    ? new PvParameter(kind, albedo)
                    : PvTestValues.parameter(kind)));
  }

  private static PvWeatherSample weather(double dni, double dhi, double ghi) {
    return new PvWeatherSample(Instant.parse("2026-06-21T12:00:00Z"), dni, dhi, ghi, 25, 2);
  }

  @ParameterizedTest
  @MethodSource("analyticCases")
  void matchesHandCalculatedPlaneComponents(
      double zenith,
      double sunAzimuth,
      double tilt,
      double arrayAzimuth,
      double beam,
      double sky,
      double ground) {
    var output =
        PvIrradiance.project(
            new PvSolarPosition(zenith, sunAzimuth),
            equipment(tilt, arrayAzimuth, 0.2),
            weather(1000, 100, 800));
    assertEquals(beam, output.beamWPerM2(), TOLERANCE);
    assertEquals(sky, output.skyWPerM2(), TOLERANCE);
    assertEquals(ground, output.groundWPerM2(), TOLERANCE);
    assertEquals(beam + sky + ground, output.totalWPerM2(), TOLERANCE);
  }

  static Stream<Arguments> analyticCases() {
    return Stream.of(
        Arguments.of(60, 180, 0, 270, 500, 100, 0),
        Arguments.of(60, 180, 90, 180, 500 * StrictMath.sqrt(3), 50, 80),
        Arguments.of(60, 0, 90, 180, 0, 50, 80),
        Arguments.of(60, 180, 60, 180, 1000, 75, 40),
        Arguments.of(90, 180, 60, 180, 0, 75, 40),
        Arguments.of(110, 180, 60, 180, 0, 75, 40),
        Arguments.of(180, 180, 0, 180, 0, 100, 0),
        Arguments.of(0, 0, 0, 180, 1000, 100, 0));
  }

  @Test
  void usesDiffuseWeatherBelowHorizonAndDoesNotInferMissingIrradiance() {
    var output =
        PvIrradiance.project(
            new PvSolarPosition(120, 180), equipment(90, 180, 1), weather(0, 200, 800));
    assertEquals(0, output.beamWPerM2());
    assertEquals(100, output.skyWPerM2(), TOLERANCE);
    assertEquals(400, output.groundWPerM2(), TOLERANCE);
  }

  @ParameterizedTest
  @ValueSource(doubles = {0, 1})
  void reflectsOnlyTheDeclaredGroundFraction(double albedo) {
    var output =
        PvIrradiance.project(
            new PvSolarPosition(90, 0), equipment(90, 180, albedo), weather(0, 0, 2000));
    assertEquals(1000 * albedo, output.groundWPerM2(), TOLERANCE);
    assertEquals(output.groundWPerM2(), output.totalWPerM2());
  }

  @Test
  void preservesSimultaneousAzimuthRotationAndIrradianceScaling() {
    var sun = new PvSolarPosition(60, 250);
    var baseline = PvIrradiance.project(sun, equipment(45, 220, 0.2), weather(500, 100, 400));
    var rotated =
        PvIrradiance.project(
            new PvSolarPosition(60, 30), equipment(45, 0, 0.2), weather(500, 100, 400));
    var doubled = PvIrradiance.project(sun, equipment(45, 220, 0.2), weather(1000, 200, 800));
    assertEquals(baseline.totalWPerM2(), rotated.totalWPerM2(), TOLERANCE);
    assertEquals(2 * baseline.totalWPerM2(), doubled.totalWPerM2(), TOLERANCE);
  }

  @Test
  void keepsFiniteNonnegativeComponentsWithinSuppliedBeamAndDiffuseBounds() {
    long seed = 27092026L;
    var random = new Random(seed);
    for (int i = 0; i < 1000; i++) {
      String replay = "Replay seed: " + seed + ", iteration: " + i;
      var sample =
          weather(
              random.nextDouble() * 2000, random.nextDouble() * 2000, random.nextDouble() * 2000);
      var output =
          PvIrradiance.project(
              new PvSolarPosition(random.nextDouble() * 180, random.nextDouble() * 360),
              equipment(random.nextDouble() * 90, random.nextDouble() * 360, random.nextDouble()),
              sample);
      assertTrue(Double.isFinite(output.totalWPerM2()), replay);
      assertTrue(output.beamWPerM2() >= 0 && output.beamWPerM2() <= sample.dniWPerM2(), replay);
      assertTrue(output.skyWPerM2() >= 0 && output.skyWPerM2() <= sample.dhiWPerM2(), replay);
      assertTrue(
          output.groundWPerM2() >= 0 && output.groundWPerM2() <= sample.ghiWPerM2() / 2, replay);
      assertTrue(output.totalWPerM2() <= 4000, replay);
    }
  }

  @Test
  @SuppressWarnings("NullAway")
  void rejectsMissingInputsAndInvalidOutputComponents() {
    var sun = new PvSolarPosition(45, 180);
    var array = equipment(45, 180, 0.2);
    var sample = weather(1000, 100, 800);
    assertThrows(NullPointerException.class, () -> PvIrradiance.project(null, array, sample));
    assertThrows(NullPointerException.class, () -> PvIrradiance.project(sun, null, sample));
    assertThrows(NullPointerException.class, () -> PvIrradiance.project(sun, array, null));
    assertThrows(IllegalArgumentException.class, () -> new PvIrradiance(Double.NaN, 0, 0));
    assertThrows(IllegalArgumentException.class, () -> new PvIrradiance(0, -1, 0));
    assertThrows(IllegalArgumentException.class, () -> new PvIrradiance(0, 0, 1001));
  }
}
