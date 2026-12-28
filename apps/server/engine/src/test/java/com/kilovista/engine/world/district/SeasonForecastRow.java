// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.world.district.WorldDistrictRun.Peak;
import com.kilovista.engine.world.district.WorldDistrictRun.Site;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.stream.Collectors;
import java.util.stream.Stream;

final class SeasonForecastRow {
  private SeasonForecastRow() {}

  private static final String SEPARATOR = " | ";

  private static String shortName(Site site) {
    return switch (site) {
      case SUBSTATION -> "Sub";
      case BLOCK -> "C";
      case A, B -> site.name();
    };
  }

  private static String cell(Peak peak, boolean showSite) {
    String text =
        String.format(
            Locale.ROOT,
            "%s%.1f%% %s %s",
            showSite ? shortName(peak.site()) + " " : "",
            peak.ratio() * 100,
            peak.start().atZone(ZoneId.of("Europe/Warsaw")).toLocalTime(),
            peak.export() ? "export" : "import");
    return peak.relativeLoading() > 1 ? "**" + text + "**" : text;
  }

  private static Optional<Peak> reverse(WorldDistrictRun run) {
    return Stream.of(Site.values())
        .flatMap(run::readings)
        .filter(Peak::export)
        .max(Comparator.comparingDouble(Peak::ratio));
  }

  static List<Peak> peaks(WorldDistrictRun run) {
    return Stream.of(Site.values())
        .map(site -> run.readings(site).max(Comparator.comparingDouble(Peak::ratio)).orElseThrow())
        .toList();
  }

  static String row(WorldDistrictRun run) {
    var peaks = peaks(run).stream().map(p -> cell(p, false)).collect(Collectors.joining(SEPARATOR));
    int count = run.estateA().cars().size() + run.estateB().cars().size() + run.blockCars().size();
    return String.format(
        Locale.ROOT,
        "%s | %s | %d/%d | %.2f",
        peaks,
        reverse(run).map(p -> cell(p, true)).orElse("—"),
        run.carsReady(),
        count,
        run.cost());
  }
}
