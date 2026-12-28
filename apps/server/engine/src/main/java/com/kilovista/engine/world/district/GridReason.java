// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.WorldCampaign.Day;
import com.kilovista.engine.WorldCampaign.Reason;
import com.kilovista.engine.world.WorldTime;
import com.kilovista.engine.world.district.CampaignPhysics.Controller;
import com.kilovista.engine.world.district.CampaignPhysics.Preview;
import java.util.List;
import java.util.Objects;
import org.jspecify.annotations.Nullable;

final class GridReason {
  private static final double LIMIT = 1;

  private GridReason() {}

  static @Nullable Reason of(Day day, Preview preview, int owned, int stationKva) {
    String site = day.worstSite();
    if (day.worstRelativeLoading() <= LIMIT || "BLOCK".equals(site)) {
      return null;
    }
    int step = day.worstStep();
    boolean export = Objects.requireNonNull(day.sites().get(site)).get(step) < 0;
    var charge = day.charge().get(site);
    if (charge != null) {
      double power = WorldCampaignTable.BATTERY.kw() * 1000.0;
      double loading = atPower(preview, site, step, stationKva, export ? power : -power);
      if (loading > LIMIT) {
        return export ? null : new Reason("battery-limit", site, step);
      }
      return since(site, step, export, charge);
    }
    return "SUBSTATION".equals(site) ? null : estate(site, step, export, owned);
  }

  private static double atPower(
      Preview preview, String site, int step, int stationKva, double watts) {
    var day = preview.day();
    var flow = preview.dispatch();
    return switch (site) {
      case "A" -> day.a()[step].relative(watts, preview.ratingA(), CampaignPhysics.REVERSE_LIMIT);
      case "B" -> day.b()[step].relative(watts, preview.ratingB(), CampaignPhysics.REVERSE_LIMIT);
      default ->
          Controller.upstream(day, flow.left(), flow.right())[step].relative(watts, stationKva, 1);
    };
  }

  private static @Nullable Reason since(
      String site, int step, boolean export, List<Integer> charge) {
    int bound = export ? 100 : 0;
    int first = step;
    while (first >= 0 && charge.get(first) == bound) {
      first--;
    }
    if (first < 0 || first == step) {
      return null;
    }
    return new Reason(export ? "battery-full" : "battery-empty", site, first + 1);
  }

  private static @Nullable Reason estate(String site, int step, boolean export, int owned) {
    int local = "A".equals(site) ? owned : owned >> 1;
    boolean inverter = (local & CampaignPhysics.INV_A) != 0;
    if ((local & CampaignPhysics.COORD_A) != 0) {
      if (export) {
        return inverter ? null : new Reason("coordination-solar", site, step);
      }
      return step < WorldTime.NIGHT_STEP ? new Reason("coordination-early", site, step) : null;
    }
    int upgrades = CampaignPhysics.LARGE_A | FinalePhysics.WALL_A;
    return inverter && !export && (local & upgrades) == 0
        ? new Reason("inverters", site, step)
        : null;
  }
}
