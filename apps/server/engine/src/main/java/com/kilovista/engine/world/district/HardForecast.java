// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static com.kilovista.engine.world.WorldTime.NIGHT_STEP;

import com.kilovista.engine.WorldCampaign.HardDay;
import com.kilovista.engine.WorldCampaign.HardSite;
import com.kilovista.engine.WorldCampaign.Risk;
import com.kilovista.engine.world.district.CampaignPhysics.Preview;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

final class HardForecast {
  private static final double LATE_ALLOWANCE = .05;

  // This unscored risk band is independent of the exact limit for a grid star.
  private static final double EXPORT_LIMIT = 1 + 4 * Math.ulp(1.0);

  private static final Comparator<HardSite> ORDER =
      Comparator.comparing(HardSite::risk).thenComparingDouble(site -> Math.abs(site.peak()));

  private HardForecast() {}

  static HardDay select(List<Preview> days) {
    return select(day("cold-or-cloudy", days.getFirst()), day("sunny-long-trips", days.getLast()));
  }

  static HardDay select(List<double[]> cloudy, List<double[]> clear) {
    return select(
        day("cold-or-cloudy", cloudy, Map.of()), day("sunny-long-trips", clear, Map.of()));
  }

  private static HardDay day(String weather, Preview preview) {
    return day(weather, CampaignPlanner.readings(preview), preview.charge());
  }

  private static HardDay select(HardDay cold, HardDay sunny) {
    return ORDER.compare(sunny.sites().get(sunny.site()), cold.sites().get(cold.site())) > 0
        ? sunny
        : cold;
  }

  private static HardDay day(
      String weather, List<double[]> traces, Map<String, List<Integer>> charge) {
    var sites = new LinkedHashMap<String, HardSite>();
    String name = CampaignPlanner.SITES.getFirst();
    var worst = site(Arrays.stream(traces.getFirst()).boxed().toList());
    sites.put(name, worst);
    for (int i = 1; i < traces.size(); i++) {
      var candidate = site(Arrays.stream(traces.get(i)).boxed().toList());
      var key = CampaignPlanner.SITES.get(i);
      sites.put(key, candidate);
      if (ORDER.compare(candidate, worst) > 0) {
        name = key;
        worst = candidate;
      }
    }
    boolean late = worst.step() == NIGHT_STEP && worst.peak() > 0;
    return new HardDay(
        weather,
        worst.risk(),
        name,
        worst.step(),
        late,
        Collections.unmodifiableMap(sites),
        charge);
  }

  static Risk risk(double value) {
    if (value < -EXPORT_LIMIT || value >= 1.05) {
      return Risk.OVER;
    }
    return value > .95 ? Risk.EDGE : Risk.SAFE;
  }

  static HardSite site(List<Double> source) {
    var readings = new ArrayList<>(source);
    if (readings.get(NIGHT_STEP) > 0) {
      readings.set(NIGHT_STEP, readings.get(NIGHT_STEP) + LATE_ALLOWANCE);
    }
    int step = 0;
    Risk risk = risk(readings.get(0));
    for (int i = 1; i < readings.size(); i++) {
      double value = readings.get(i);
      Risk candidate = risk(value);
      if (candidate.compareTo(risk) > 0
          || (candidate == risk && Math.abs(value) > Math.abs(readings.get(step)))) {
        step = i;
        risk = candidate;
      }
    }
    return new HardSite(List.copyOf(readings), readings.get(step), step, risk);
  }
}
