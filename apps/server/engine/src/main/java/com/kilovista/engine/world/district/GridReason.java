// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.WorldCampaign.Day;
import com.kilovista.engine.WorldCampaign.Reason;
import com.kilovista.engine.world.WorldTime;
import com.kilovista.engine.world.district.CampaignPhysics.Preview;
import com.kilovista.engine.world.district.CommunityBattery.Load;
import com.kilovista.engine.world.district.WorldDistrictRun.Site;
import java.util.List;
import java.util.Objects;
import org.jspecify.annotations.Nullable;

final class GridReason {
  private static final double LIMIT = 1;

  private GridReason() {}

  static @Nullable Reason of(Day day, Preview preview, int owned, int stationKva) {
    Site site = Site.valueOf(day.worstSite());
    if (day.worstRelativeLoading() <= LIMIT || site == Site.BLOCK) {
      return null;
    }
    int step = day.worstStep();
    boolean export = Objects.requireNonNull(day.sites().get(site.name())).get(step) < 0;
    var charge = day.charge().get(site.name());
    if (charge != null) {
      double power = CampaignRules.BATTERY.kw() * 1000.0;
      double loading = atPower(preview, site, step, stationKva, owned, export ? power : -power);
      if (loading > LIMIT) {
        return export ? null : new Reason("battery-limit", site.name(), step);
      }
      return since(site, step, export, charge);
    }
    return site == Site.SUBSTATION ? null : estate(site, step, export, owned);
  }

  private static double atPower(
      Preview preview, Site site, int step, int stationKva, int owned, double watts) {
    var day = preview.day();
    var flow = preview.dispatch();
    return switch (site) {
      case A ->
          atTransformer(
              day.a().get(step),
              day.solarA().at(step),
              watts,
              preview.ratingA(),
              (owned & CampaignPhysics.INV_A) != 0);
      case B ->
          atTransformer(
              day.b().get(step),
              day.solarB().at(step),
              watts,
              preview.ratingB(),
              (owned & CampaignPhysics.INV_B) != 0);
      case SUBSTATION ->
          day.sub()
              .get(step)
              .relative(
                  flow.left().delta().at(step) + flow.right().delta().at(step) + watts,
                  stationKva,
                  1);
      case BLOCK -> throw new IllegalArgumentException("Block C has no battery");
    };
  }

  static double atTransformer(Load load, double solar, double watts, int rating, boolean inverter) {
    double reverse = CampaignPhysics.REVERSE_LIMIT;
    double cut =
        inverter && watts > 0
            ? CampaignPhysics.trim(
                load, watts, solar, CampaignPhysics.DEPTH, rating * 1000 * reverse)
            : 0;
    return load.relative(watts + cut, rating, reverse);
  }

  static @Nullable Reason since(Site site, int step, boolean export, List<Integer> charge) {
    int bound = export ? 100 : 0;
    int first = step;
    while (first >= 0 && charge.get(first) == bound) {
      first--;
    }
    if (first == step) {
      return null;
    }
    return new Reason(export ? "battery-full" : "battery-empty", site.name(), first + 1);
  }

  private static @Nullable Reason estate(Site site, int step, boolean export, int owned) {
    int local = site == Site.A ? owned : owned >> 1;
    boolean inverter = (local & CampaignPhysics.INV_A) != 0;
    if ((local & CampaignPhysics.COORD_A) != 0) {
      if (export) {
        return inverter ? null : new Reason("coordination-solar", site.name(), step);
      }
      return step < WorldTime.NIGHT_STEP
          ? new Reason("coordination-early", site.name(), step)
          : null;
    }
    int upgrades = CampaignPhysics.LARGE_A | FinalePhysics.WALL_A;
    return inverter && !export && (local & upgrades) == 0
        ? new Reason("inverters", site.name(), step)
        : null;
  }
}
