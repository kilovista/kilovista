// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.world.WorldTime;
import com.kilovista.engine.world.district.CampaignPhysics.Day;
import com.kilovista.engine.world.district.CommunityBattery.Load;
import java.util.List;

/** Permanent additions, including fixed public AC-side demand from 16:00 to 20:00. */
record FinaleEvent(int secondCarPercent, int squareKw, int homes) {
  static final FinaleEvent CITY = new FinaleEvent(15, 100, 4);

  static final int START = 16;

  static final int END = 20;

  double publicLoad(int step) {
    return step >= (START - 12) * 4 && step < (END - 12) * 4 ? squareKw * 1000.0 : 0;
  }

  Day supply(Day d) {
    if (squareKw == 0) {
      return d;
    }
    var sub = d.sub().toArray(Load[]::new);
    double bill = 0;
    for (int i = 0; i < sub.length; i++) {
      double load = publicLoad(i);
      sub[i] = new Load(sub[i].watts() + load, sub[i].base());
      bill += load / 4000 * WorldTime.ratePerKwh(i);
    }
    return new Day(
        d.a(),
        d.b(),
        List.of(sub),
        d.solarA(),
        d.solarB(),
        d.connections(),
        d.carsReady(),
        d.carsTotal(),
        d.block(),
        d.ready(),
        d.bill() + bill);
  }
}
