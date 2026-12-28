// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.cases;

import com.kilovista.engine.world.cases.LateCase.Conditions;
import com.kilovista.engine.world.cases.LateCase.Result;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalTime;
import java.util.List;
import java.util.Locale;

public final class LateTable {
  private LateTable() {}

  public static void main(String[] args) throws IOException {
    var path = Path.of(args[0]);
    Files.createDirectories(path.getParent());
    Files.writeString(path, markdown());
  }

  static String markdown() {
    var rows = LateCase.choices();
    var out =
        new StringBuilder(
            """
        # The late return — a year on call

        Low reserves displace more expensive evening electricity but can leave
        the car short when the hospital calls. High reserves protect trips but
        buy less relief from the evening tariff. Charging early overlaps the
        boiler. Waiting keeps the car near its reserve longer.

        ## Rules and limits

        Pick a minimum evening reserve and a nightly start once for 365 nights.
        Allow at most 10 red nights (at least 97% ready), keep the tutorial's
        10 kW service and save at least 600 price units (50 per month).

        Each cycle starts with the previous morning's charge. Drive the usual
        50 km, return at 17:00. Supply only the house from 17:00 to 22:00,
        stopping at the reserve. A call interrupts either direction immediately.
        Drive the round trip, spend two hours away including handover, then
        resume the applicable rule. Charge to capacity from the chosen hour
        or return, whichever is later, until 06:00. A reserve never forces
        charging before that hour. Never export. Use 15-minute average power.

        Red if short at the call or at 06:00 for the next usual trip, once
        even if both fail. On a shortage buy exactly the missing stored energy
        at a public rapid charger at departure or en route. The delay counts
        as a failure even though the trip completes. Assume the stop fits in
        the trip window. The actual morning purchase belongs to the next cycle.
        Never borrow below the floor. No daily reset.

        ## Inputs

        * WorldEstate seed 2026, non-PV car home 11, chosen for a substantial
          cooking peak (12.78 kWh from 17:00 to 22:00). Repeat its full profile.
          CampaignTutorial boiler 3 kW from 22:00 to midnight. On cold nights
          add an authored 1.5 kW room heater at midnight, stepping down by
          0.5 kW each hour to zero at 03:00 as the room warms (3 kWh extra).
        * Authored small EV, 35 kWh in a 30–40 kWh class, 3 kWh protected
          (roughly 5–10% for battery protection). Start full at 32 usable.
          Winter consumption 0.20 kWh/km (assumed 0.18–0.24). The 50 km
          commute uses 10 kWh, leaving at most 22 for the evening. Reserve
          22 therefore keeps everything. Hospital routes 60 or 75 km use
          12 or 15 kWh, allowing a detour and a short handover within two hours.
        * Apply WorldPower's 7.2 kW and 90% efficiency in each direction
          (symmetric inverter assumption, 81% round trip). WorldTime prices
          1.20 price units/kWh by day and 0.60 from 22:00 to 06:00. Compare with
          no discharge at the same hour on identical trips, including public
          purchases at 4 price units per stored kWh. Base costs cancel. Value missing final charge
          at night price divided by efficiency in both runs. No rent.
        * Authored winter stress year, 365 identical clock days without DST.
          Seed 20261222, java.util.Random, four draws each day even if no call.
          Season.WINTER at 18:00 with independent 30% chance of a 5 K snap.
          Cold doubles call probability from 22% to 44% (28.6% overall),
          representing extra cover. At most one call, uniform over 44 quarters
          from 17:00 through 03:45 so she can return by six. Each hour has
          2% mild or 4% cold unconditional chance, zero outside that window.
          Independently 60% take the longer route. No fixed event totals.


        ## Every choice

        Worst is the first smallest trip margin. Show night, weather, call time,
        route, energy at call and at six, then signed worst margin. Peak ties
        take the first. Public counts nights with purchases and total stored kWh.
        Positive margins are spare red nights, kW and price units above target.

        """);
    out.append("| Start | Reserve | Red | Worst (km, kWh) | Peak kW @ night/time | Public |");
    out.append(" Saved | Ready/connection/saving | Margins | Why |\n");
    out.append("|---".repeat(10)).append("|\n");
    for (var r : rows) {
      row(out, r);
    }
    out.append(
        """

        ## Midnight/16, one factor at a time

        Trip scales both drives. Home includes boiler and heater. Prices perturb
        the two grid bands. Call probability scales both weather thresholds.

        | Change | Factor | Calls | Red | Peak kW | Saved | Stars |
        |---|---|---|---|---|---|---|
        """);
    for (double f : List.of(.95, 1.05)) {
      stress(out, "Trip", f, new Conditions(f, 1, 1, 1, 1));
      stress(out, "Home", f, new Conditions(1, f, 1, 1, 1));
      stress(out, "Day", f, new Conditions(1, 1, f, 1, 1));
      stress(out, "Night", f, new Conditions(1, 1, 1, f, 1));
      stress(out, "Both prices", f, new Conditions(1, 1, f, f, 1));
      stress(out, "Call chance", f, new Conditions(1, 1, 1, 1, f));
    }
    out.append(stability());
    out.append("\n## Dots in order, 25 per line then 15 (G ready, R missed)\n");
    for (int level : List.of(16, 10)) {
      var result =
          rows.stream().filter(r -> r.hour() == 0 && r.level() == level).findFirst().orElseThrow();
      out.append("\nMidnight / ").append(level).append(" kWh\n\n```\n");
      for (var n : result.nights()) {
        out.append(n.ready() ? 'G' : 'R');
        if (n.number() % 25 == 0) {
          out.append('\n');
        }
      }
      out.append("\n```\n");
    }
    return out.append("\nKeep enough energy for unexpected calls, even when using the car")
        .append(" to power the house looks cheaper.\n")
        .toString();
  }

  private static String time(int step) {
    return LocalTime.NOON.plusMinutes(15L * step).toString();
  }

  private static void row(StringBuilder out, Result r) {
    var w = r.worst();
    var e = w.evening();
    var p = r.peak();
    var stops = r.nights().stream().filter(n -> n.publicKwh() > 0).toList();
    out.append(
        String.format(
            Locale.ROOT,
            "| %02d | %d | %d | #%d %.1f°C %s %.0f km, %.2f / %.2f (%+.2f)"
                + " | %.2f @ %d/%s | %d / %.2f | %.2f | %s/%s/%s | %+d / %+.2f / %+.2f | %s |%n",
            r.hour(),
            r.level(),
            r.red(),
            w.number(),
            e.degrees(),
            time(e.call()),
            e.distance(),
            w.atCall(),
            w.morning(),
            w.margin(),
            p.peak(),
            p.number(),
            time(p.step()),
            stops.size(),
            stops.stream().mapToDouble(LateCase.Night::publicKwh).sum(),
            r.saving(),
            r.ready() ? "Y" : "N",
            r.connection() ? "Y" : "N",
            r.saves() ? "Y" : "N",
            LateCase.RED - r.red(),
            LateCase.LIMIT - p.peak(),
            r.saving() - LateCase.SAVING,
            r.reason()));
  }

  private static void stress(StringBuilder out, String name, double f, Conditions c) {
    var days = LateCase.evenings(LateCase.SEED, c);
    var r = LateCase.hour(0, days, c).get(2);
    out.append(
        String.format(
            Locale.ROOT,
            "| %s | %.2f | %d | %d | %.2f | %.2f | %d |%n",
            name,
            f,
            days.stream().filter(e -> e.distance() > 0).count(),
            r.red(),
            r.peak().peak(),
            r.saving(),
            r.stars()));
  }

  static String stability() {
    int kept = 0;
    int other = 0;
    int none = 0;
    final int sole = 1;
    for (int seed = 1; seed <= 200; seed++) {
      var wins =
          LateCase.choices(seed, LateCase.BASE).stream().filter(r -> r.stars() == 3).toList();
      if (wins.stream().anyMatch(r -> r.hour() == 0 && r.level() == 16)) {
        kept++;
      } else if (wins.size() == sole) {
        other++;
      } else if (wins.isEmpty()) {
        none++;
      }
    }
    return String.format(
        Locale.ROOT,
        """

        ## Other years

        All 25 choices on seeds 1–200. Reference wins %d/200, a different sole
        winner %d/200, no winner %d/200.
        """,
        kept,
        other,
        none);
  }
}
