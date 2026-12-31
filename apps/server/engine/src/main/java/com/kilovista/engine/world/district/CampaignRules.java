// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.world.district.CampaignSearch.Prices;
import java.util.List;

/** Shared Riverside defaults. Item order is part of the plan encoding. */
final class CampaignRules {
  static final int SEED = 2026;

  static final Prices PRICES = new Prices(88, 47, 2, 2, 30, 30, 50, 50);

  static final CommunityBattery BATTERY = new CommunityBattery(115, 500);

  static final List<String> ITEMS = List.of("CA", "CB", "BA", "BB", "BS", "TA", "TB", "IA", "IB");

  private CampaignRules() {}

  static int equipmentCost(int mask, Finale.Prices prices) {
    return PRICES.cost(mask)
        + ((mask & FinalePhysics.STATION) == 0 ? 0 : prices.TS())
        + ((mask & FinalePhysics.WALL_A) == 0 ? 0 : prices.WA())
        + ((mask & FinalePhysics.WALL_B) == 0 ? 0 : prices.WB());
  }
}
