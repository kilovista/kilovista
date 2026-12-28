// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.cases;

import com.kilovista.engine.world.cases.RoofCase.Conditions;
import com.kilovista.engine.world.cases.RoofCase.Direction;
import com.kilovista.engine.world.cases.RoofCase.Result;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.Predicate;

public final class RoofTable {
  private RoofTable() {}

  public static void main(String[] args) throws IOException {
    var path = Path.of(args[0]);
    Files.createDirectories(path.getParent());
    Files.writeString(path, markdown());
  }

  static String markdown() {
    var out =
        new StringBuilder(
            """
        # East-west roof

        Warsaw noon on 17 July 2027 to noon next day, 96 quarters, times mark starts.
        Summer draw 3 gives clear skies, warm cells and daylight through dinner.
        Homes 0–7 of the default 80 (seed 2026) form a short street on feeder zero.
        Only seeded base use counts. Neighbours share within each quarter before export.
        Made means AC after conversion, with no grid curtailment or storage.

        Each roof has 6–22 modules of 400 Wp in even steps of four for equal halves,
        from a small 2.4 kWp starter to 8.8 kWp on a full roof. Fixed 35° pitched
        faces point east, south or west, or split equally east and west before inversion.
        One kW AC per kWp avoids oversizing effects. RoofSun adapts the engine PV chain
        with authored open-rack cooling (25 + 6.84 × wind, 2 m/s at 10 m), seasonal air,
        −0.4%/K, 5% other DC loss, 1% dirt, no snow, shade or standby, 96% nominal
        inverter efficiency and 0.2 ground reflectance for ordinary dark surroundings.

        ClearSky and SPA both sample the quarter midpoint at the same
        52° N, 21° E, 100 m site. The [Boland split](https://pvlib-python.readthedocs.io/en/stable/reference/generated/pvlib.irradiance.boland.html)
        uses 15-minute coefficients 8.645 and 0.613 and ClearSky's extraterrestrial flux.
        This empirical estimate cannot resolve local haze or changes within a quarter.
        Cap clearness at one and direct normal at extraterrestrial flux, treating sun
        below 3° as diffuse. Residual diffuse preserves horizontal energy. Isotropic sky.

        Y/N in order, scored before rounding. Export ≤30 kW, generation ≥240 kWh,
        shared solar coverage ≥50% of 17:00–20:00 consumption by energy.

        | Direction | Panels | Export kW | Time | Made kWh | Used kWh | Dinner % | Stars | Why |
        |---|---|---|---|---|---|---|---|---|
        """);
    var runs = RoofCase.choices();
    for (var r : runs) {
      out.append(
          String.format(
              Locale.ROOT,
              "| %s | %d | %.2f | %s | %.2f | %.2f | %.2f | %s%s%s | %s |%n",
              r.direction(),
              r.panels(),
              r.peak().exportW() / 1000,
              LocalTime.NOON.plusMinutes(15L * r.peak().index()),
              r.madeKwh(),
              r.usedKwh(),
              100 * r.eveningShare(),
              yn(r.line()),
              yn(r.energy()),
              yn(r.evening()),
              reason(r)));
    }
    out.append("\nLosses for line, generation and dinner\n\n");
    summary(out, runs, "Made ≥240 kWh (30 per home, five hours at 6 kW)", Result::energy);
    out.append(
        """

        ## Separate stresses

        Light scales both components together. Reference is split 14.

        | Change | Winners | Reference stars | Export kW | Made kWh | Dinner % |
        |---|---|---|---|---|---|
        """);
    stress(out, "Base", RoofCase.BASE);
    for (double f : List.of(.95, 1.05)) {
      stress(out, "Light ×" + f, new Conditions(f, 1, 1));
      stress(out, "Use ×" + f, new Conditions(1, f, 1));
      stress(out, "Limit ×" + f, new Conditions(1, 1, f));
    }
    out.append(
        """

    **Lesson.** Turning some panels west can cover dinner while a smaller array keeps export safe.
    """);
    return out.toString();
  }

  private static String yn(boolean pass) {
    return pass ? "Y" : "N";
  }

  static String reason(Result r) {
    var failures = new ArrayList<String>();
    if (!r.line()) {
      failures.add("export exceeds capacity");
    }
    if (!r.energy()) {
      failures.add("generation falls short");
    }
    if (!r.evening()) {
      failures.add("dinner needs more sunlight");
    }
    if (failures.isEmpty()) {
      return "The roofs meet daily and dinner targets without overloading the line.";
    }
    return "With " + r.panels() + " panels, " + String.join(" and ", failures) + ".";
  }

  private static void summary(
      StringBuilder out, List<Result> runs, String name, Predicate<Result> energy) {
    List<Predicate<Result>> stars = List.of(Result::line, energy, Result::evening);
    out.append(name);
    for (var star : stars) {
      var lost = runs.stream().filter(star.negate()).toList();
      long alone =
          lost.stream().filter(r -> stars.stream().filter(s -> s.test(r)).count() == 2).count();
      out.append(" • ").append(lost.size()).append(" lost (").append(alone).append(" alone)");
    }
    out.append(" • ")
        .append(runs.stream().filter(r -> stars.stream().allMatch(s -> s.test(r))).count())
        .append(" winners\n");
  }

  private static void stress(StringBuilder out, String name, Conditions c) {
    var runs = RoofCase.choices(c);
    var ref =
        runs.stream()
            .filter(r -> r.direction() == Direction.SPLIT && r.panels() == 14)
            .findFirst()
            .orElseThrow();
    out.append(
        String.format(
            Locale.ROOT,
            "| %s | %d | %d | %.2f | %.2f | %.2f |%n",
            name,
            runs.stream().filter(r -> r.stars() == 3).count(),
            ref.stars(),
            ref.peak().exportW() / 1000,
            ref.madeKwh(),
            100 * ref.eveningShare()));
  }
}
