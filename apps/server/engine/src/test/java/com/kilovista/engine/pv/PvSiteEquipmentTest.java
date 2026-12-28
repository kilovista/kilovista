// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;

@SuppressWarnings({
  "PMD.UnitTestAssertionsShouldIncludeMessage",
  "PMD.UnitTestContainsTooManyAsserts"
})
class PvSiteEquipmentTest {
  @Test
  void admitsSiteBounds() {
    assertEquals(-90, new PvSite(-90, -180, -500).latitudeDegrees());
    assertEquals(9000, new PvSite(90, Math.nextDown(180.0), 9000).altitudeM());
  }

  @Test
  void rejectsSiteBoundsAndNonfiniteValues() {
    for (double value : new double[] {-91, 91, Double.NaN, Double.POSITIVE_INFINITY}) {
      assertThrows(IllegalArgumentException.class, () -> new PvSite(value, 0, 0));
    }
    for (double value : new double[] {-181, 180, Double.NaN, Double.NEGATIVE_INFINITY}) {
      assertThrows(IllegalArgumentException.class, () -> new PvSite(0, value, 0));
    }
    for (double value : new double[] {-501, 9001, Double.NaN, Double.POSITIVE_INFINITY}) {
      assertThrows(IllegalArgumentException.class, () -> new PvSite(0, 0, value));
    }
  }

  @Test
  void admitsRatioBounds() {
    assertEquals(0.1, PvTestValues.equipment(1, 10, 10).dcRatingW() / 10);
    assertEquals(2, PvTestValues.equipment(1000000, 500000, 0).dcRatingW() / 500000);
  }

  @Test
  void rejectsRatingCombinationsAndStandby() {
    for (double[] ratings :
        new double[][] {
          {0, 0},
          {0, 1},
          {1, 0},
          {.5, 1},
          {1, .5},
          {1, 11},
          {3, 1},
          {1000001, 1000000},
          {1000000, 1000001},
          {Double.NaN, 1},
          {1, Double.POSITIVE_INFINITY}
        }) {
      assertThrows(
          IllegalArgumentException.class, () -> PvTestValues.equipment(ratings[0], ratings[1], 0));
    }
    assertThrows(IllegalArgumentException.class, () -> PvTestValues.equipment(1, 1, 2));
  }

  @Test
  @SuppressWarnings("NullAway")
  void checksOrientation() {
    var profile = PvTestValues.profile(PvTestValues::parameter);
    assertEquals(90, new PvEquipment(1, 1, 90, Math.nextDown(360.0), profile).tiltDegrees());
    for (double tilt : new double[] {-1, 91, Double.NaN}) {
      assertThrows(IllegalArgumentException.class, () -> new PvEquipment(1, 1, tilt, 0, profile));
    }
    for (double azimuth : new double[] {-1, 360, Double.POSITIVE_INFINITY}) {
      assertThrows(
          IllegalArgumentException.class, () -> new PvEquipment(1, 1, 0, azimuth, profile));
    }
    assertThrows(NullPointerException.class, () -> new PvEquipment(1, 1, 0, 0, null));
  }
}
