// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;

class PvSpaGeometryTest {
  @ParameterizedTest(name = "{0}")
  @MethodSource("referenceCases")
  void matchesEveryGeometricReference(PvSpaReferenceCases.Case reference) {
    var mode = fixed(reference.deltaTSeconds());
    var actual = PvSpaGeometry.evaluate(reference.site(), reference.midpoint(), mode);
    double difference =
        StrictMath.abs(actual.azimuthDegrees() - reference.expected().azimuthDegrees());
    double circularDistance = StrictMath.min(difference, 360 - difference);
    assertAll(
        () ->
            assertEquals(
                reference.expected().zenithDegrees(),
                actual.zenithDegrees(),
                reference.zenithTolerance(),
                reference.id() + " geometric zenith"),
        () ->
            assertTrue(
                circularDistance <= reference.azimuthTolerance(), reference.id() + " azimuth"),
        () ->
            assertEquals(
                actual,
                PvSpaGeometry.evaluate(reference.site(), reference.midpoint(), mode),
                reference.id() + " exact repeated evaluation"));
  }

  static Stream<PvSpaReferenceCases.Case> referenceCases() {
    return PvSpaReferenceCases.cases().stream();
  }

  @Test
  void usesExactlySixteenCases() {
    assertEquals(16, PvSpaReferenceCases.cases().size(), "scalar reference count");
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "2000-01-01T12:00:00.500Z",
        "2005-01-01T12:00:00Z",
        "2050-01-01T12:00:00Z",
        "2100-12-31T23:59:59.500Z"
      })
  void integratesDefaultResolverIdenticallyToExplicitResolvedSeconds(String time) {
    Instant midpoint = Instant.parse(time);
    var site = new PvSite(45, 0, 100);
    var mode = new PvDeltaT.EspenakMeeus2007();
    assertEquals(
        PvSpaGeometry.evaluate(site, midpoint, fixed(PvDeltaTEvaluator.seconds(mode, midpoint))),
        PvSpaGeometry.evaluate(site, midpoint, mode),
        "Default and explicitly resolved modes agree");
  }

  @Test
  @SuppressWarnings("NullAway")
  void rejectsNullArgumentsAndUnsupportedMidpoints() {
    var site = new PvSite(0, 0, 0);
    Instant start = Instant.parse("2000-01-01T00:00:00Z");
    assertAll(
        () ->
            assertThrows(
                NullPointerException.class,
                () -> PvSpaGeometry.evaluate(null, start, fixed(67)),
                "Site is required"),
        () ->
            assertThrows(
                NullPointerException.class,
                () -> PvSpaGeometry.evaluate(site, null, fixed(67)),
                "Midpoint is required"),
        () ->
            assertThrows(
                NullPointerException.class,
                () -> PvSpaGeometry.evaluate(site, start, null),
                "Delta-T mode is required"),
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> PvSpaGeometry.evaluate(site, start.minusNanos(1), fixed(67)),
                "Lower year bound"),
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () ->
                    PvSpaGeometry.evaluate(site, Instant.parse("2101-01-01T00:00:00Z"), fixed(67)),
                "Upper year bound"));
  }

  private static PvDeltaT.Fixed fixed(double seconds) {
    return new PvDeltaT.Fixed(new PvParameter(PvParameterKind.DELTA_T_SECONDS, seconds));
  }
}
