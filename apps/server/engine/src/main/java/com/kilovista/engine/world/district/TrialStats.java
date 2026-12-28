// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.world.district.CampaignPhysics.Preview;

/** One replayed day, including the worst site. */
record TrialStats(double peak, int driver, boolean ready, double bill, int siteIndex) {
  int code() {
    return overloaded() ? siteIndex * 4 + driver : ready ? 0 : 17;
  }

  boolean overloaded() {
    return peak > 1;
  }

  boolean safe() {
    return !overloaded() && ready;
  }

  static TrialStats read(Preview preview, int rating) {
    double peak = -1;
    int driver = 0;
    int worstSite = 0;
    var series = CampaignPlanner.readings(preview, rating);
    for (int site = 0; site < series.size(); site++) {
      var values = series.get(site);
      for (int step = 0; step < values.length; step++) {
        double value = values[step];
        if (StrictMath.abs(value) > peak) {
          peak = StrictMath.abs(value);
          worstSite = site;
          driver = FinalePhysics.driver(value < 0 ? -1 : step);
        }
      }
    }
    var flows = preview.dispatch();
    double bill =
        preview.day().bill()
            + flows.left().battery().cost()
            + flows.right().battery().cost()
            + flows.left().lostSolar()
            + flows.right().lostSolar();
    return new TrialStats(peak, driver, preview.day().ready(), bill, worstSite);
  }

  String cause() {
    return Finale.Scores.describe(siteIndex * 4 + driver);
  }
}
