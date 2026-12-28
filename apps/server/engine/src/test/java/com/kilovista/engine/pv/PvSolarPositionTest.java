// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;

class PvSolarPositionTest {
  @Test
  void admitsGeometricAngleBoundaries() {
    assertAll(
        () -> assertEquals(0, new PvSolarPosition(0, 0).zenithDegrees(), "Zenith endpoint"),
        () ->
            assertEquals(
                180,
                new PvSolarPosition(180, StrictMath.nextDown(360.0)).zenithDegrees(),
                "Nadir endpoint"));
  }

  @Test
  void rejectsNonfiniteOrOutOfRangeAngles() {
    assertAll(
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> new PvSolarPosition(-1, 0),
                "Negative zenith"),
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> new PvSolarPosition(181, 0),
                "Zenith above nadir"),
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> new PvSolarPosition(0, -1),
                "Negative azimuth"),
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> new PvSolarPosition(0, 360),
                "Azimuth full turn must be zero"),
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> new PvSolarPosition(Double.NaN, 0),
                "Nonfinite zenith"),
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> new PvSolarPosition(0, Double.POSITIVE_INFINITY),
                "Nonfinite azimuth"));
  }
}
