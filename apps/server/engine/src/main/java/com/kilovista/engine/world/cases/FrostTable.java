// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.cases;

import com.kilovista.engine.world.WorldTime;
import com.kilovista.engine.world.cases.FrostCase.Conditions;
import com.kilovista.engine.world.cases.FrostCase.Limit;
import com.kilovista.engine.world.cases.FrostCase.Result;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Locale;

public final class FrostTable {
  private FrostTable() {}

  public static void main(String[] args) throws IOException {
    var path = Path.of(args[0]);
    Files.createDirectories(path.getParent());
    Files.writeString(path, markdown());
  }

  static String markdown() {
    var out =
        new StringBuilder(
            """
        # Before the frost

        Warsaw noon to noon, residents home throughout. Seed 2026, house 22, base load only
        plus heating. Winter weather drops another 4 K from 17:00 to 22:00.
        Walls start at 20 °C. Both energy and bill include restoration to 20 °C by noon.
        Electricity costs 1.20 price units/kWh except 22:00–06:00 at 0.60.
        Boost from noon until 17:00. Five hours gives the walls time to absorb heat.
        The 17:00–20:00 electric limits are full thermostat control, light (600 W),
        half (400 W), deep (250 W) and off. Half refers to roughly 800 W at the front.
        The usual target is 20 °C, with a shared 19.5 °C sleep setting from 22:00 to 05:00.

        Stars in order (Y/N) require air at least 19 °C, air at most 22.5 °C and
        house power below 2025 W from 17:00 to 20:00. The bill is informational.
        Scores use unrounded values. Air extrema include both sides of each switch.
        Peak times start the quarter.

        | +°C | Limit | Low °C | Time | High °C | Time | Peak W | Time | kWh | Bill | Stars | Why |
        |---|---|---|---|---|---|---|---|---|---|---|---|
        """);
    for (var r : FrostCase.choices()) {
      var low = r.low();
      var high = r.high();
      var peak = r.peak();
      out.append(
          String.format(
              Locale.ROOT,
              "| +%d | %s | %.3f | %s | %.3f | %s | %.1f | %s | %.3f | %.2f | %d %s%s%s | %s |%n",
              r.degrees(),
              r.limit(),
              low.celsius(),
              time(low.index()),
              high.celsius(),
              time(high.index()),
              peak.connectionW(),
              time(peak.index()),
              r.kwh(),
              r.bill(),
              r.stars(),
              r.warm() ? "Y" : "N",
              r.fresh() ? "Y" : "N",
              r.connected() ? "Y" : "N",
              reason(r)));
    }
    out.append(
        """

        ## House and limits

        The insulated house loses 2.04 kW at −10 °C (68 W/K). Wall capacity (12 MJ/K)
        and coupling (0.001 K/W) follow the campaign house. The front stays within
        the pump curve even under stress. The street allows about 280 W for heating
        at the 1.745 kW household peak. A deeper cut risks losing comfort.

        ## Sensitivity

        Change one factor at a time. Outdoor factors multiply every Celsius reading.

        | Factor | +2 °C deep stars | Winners / 20 |
        |---|---|---|
        """);
    for (double factor : new double[] {0.95, 1.05}) {
      stress(out, "Envelope resistance", factor, new Conditions(factor, 1, 1));
      stress(out, "Wall capacity", factor, new Conditions(1, factor, 1));
      stress(out, "Outdoor °C", factor, new Conditions(1, 1, factor));
    }
    return out.toString();
  }

  static String reason(Result r) {
    var causes = new ArrayList<String>();
    if (r.low().celsius() < FrostCase.LOWER_C) {
      causes.add(String.format(Locale.ROOT, "air fell to %.3f°C", r.low().celsius()));
    }
    if (r.high().celsius() > FrostCase.UPPER_C) {
      causes.add(String.format(Locale.ROOT, "air reached %.3f°C", r.high().celsius()));
    }
    if (!r.connected()) {
      causes.add(String.format(Locale.ROOT, "demand reached %.1fW", r.peak().connectionW()));
    }
    if (causes.isEmpty()) {
      return String.format(
          Locale.ROOT,
          "Stored heat kept air between %.2f°C and %.2f°C while demand peaked at %.0fW.",
          r.low().celsius(),
          r.high().celsius(),
          r.peak().connectionW());
    }
    String sentence = String.join(" and ", causes);
    return Character.toUpperCase(sentence.charAt(0)) + sentence.substring(1) + ".";
  }

  private static String time(int index) {
    return LocalTime.NOON.plusMinutes((long) index * WorldTime.STEP_MINUTES).toString();
  }

  private static void stress(StringBuilder out, String name, double factor, Conditions conditions) {
    var runs = FrostCase.choices(conditions);
    var winner =
        runs.stream()
            .filter(r -> r.degrees() == 2 && r.limit() == Limit.DEEP)
            .findFirst()
            .orElseThrow();
    long count = runs.stream().filter(r -> r.stars() == 3).count();
    out.append(
        String.format(
            Locale.ROOT, "| %s × %.2f | %d | %d |%n", name, factor, winner.stars(), count));
  }
}
