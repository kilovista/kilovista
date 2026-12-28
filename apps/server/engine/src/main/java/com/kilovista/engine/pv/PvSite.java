// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

public record PvSite(double latitudeDegrees, double longitudeDegrees, double altitudeM) {
  public PvSite {
    PvChecks.range(latitudeDegrees, -90, 90, "latitudeDegrees");
    PvChecks.range(longitudeDegrees, -180, 180, "longitudeDegrees");
    PvChecks.below(longitudeDegrees, 180, "longitudeDegrees");
    PvChecks.range(altitudeM, -500, 9000, "altitudeM");
  }
}
