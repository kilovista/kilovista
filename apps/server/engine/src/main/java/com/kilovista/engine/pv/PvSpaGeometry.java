// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import java.time.Instant;
import java.util.Objects;

/** Geometric SPA from Reda and Andreas, NREL/TP-560-34302, January 2008, sections 3.1 to 3.15. */
public final class PvSpaGeometry {
  private PvSpaGeometry() {}

  public static PvSolarPosition evaluate(PvSite site, Instant midpoint, PvDeltaT mode) {
    Objects.requireNonNull(site, "site");
    double deltaT = PvDeltaTEvaluator.seconds(mode, midpoint);
    PvSpaTime time = PvSpaTime.at(midpoint, deltaT);
    var earth = PvSpaHeliocentric.evaluate(time.ephemerisMillennium());
    var nutation = PvSpaNutation.evaluate(time.ephemerisCentury(), time.ephemerisMillennium());
    return PvSpaTopocentric.evaluate(site, PvSpaGeocentric.evaluate(time, earth, nutation));
  }
}
