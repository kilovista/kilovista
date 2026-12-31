// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.cases;

import com.kilovista.engine.world.WorldPower;
import com.kilovista.engine.world.WorldTime;
import com.kilovista.engine.world.cases.BlockCase.Car;
import com.kilovista.engine.world.cases.BlockCase.Result;
import com.kilovista.engine.world.cases.BlockCase.Rule;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Locale;

public final class BlockTable {
  private BlockTable() {}

  public static void main(String[] args) throws IOException {
    var path = Path.of(args[0]);
    Files.createDirectories(path.getParent());
    Files.writeString(path, markdown());
  }

  static String markdown() {
    var out =
        new StringBuilder(
            """
        # Eight cars, power for four

        Block C, district seed 2026, 16:00–06:00 Warsaw time, no sun.
        Synthetic inputs are a steady −4 °C, a 124 kW connection, departures and battery needs.
        The total covers all 48 flats, heating and charging. Peaks are quarter-hour means.
        Drivers pay for metered AC at 1.20 price units/kWh before 22:00 and 0.60 afterwards.

        For the fair bill star, each paying driver must average at most 0.75 price units/kWh.
        At most a quarter of any driver's energy can come from the expensive period.

        Cars 1–3 return from the same shift at 21:30. Other arrivals use the district seed.
        Car 6 needs a long-trip refill. Its charger adds at most 6.48 kWh per hour.
        Least slack first gives priority to the smallest time cushion after charging.
        Tied cars split power until another car catches up or a charger reaches its cap.

        | Car | Arrival | Departure | Battery kWh |
        |---|---|---|---|
        """);
    for (var car : BlockCase.visits(1)) {
      out.append(
          String.format(
              Locale.ROOT,
              "| %d | %s | %s | %.1f |%n",
              car.id(),
              time(car.arrival()),
              time(car.departure()),
              car.needWh() / 1000));
    }
    out.append(
        """

        | Rule | Start | Peak kW | Time | Ready | Gap kWh | Max price/kWh | Bill | Stars | Why |
        |---|---|---|---|---|---|---|---|---|---|
        """);
    for (var r : BlockCase.choices()) {
      var worst = r.largestDeficit();
      String gap =
          worst.missingWh() == 0
              ? "0"
              : String.format(
                  Locale.ROOT, "%.2f (car %d)", worst.missingWh() / 1000, worst.visit().id());
      out.append(
          String.format(
              Locale.ROOT,
              "| %s | %s | %.2f | %s | %d/8 | %s | %.3f | %.2f | %d | %s |%n",
              r.rule(),
              time(r.start()),
              r.peak().connectionW() / 1000,
              time(r.peak().index()),
              r.ready(),
              gap,
              r.highestPrice(),
              r.bill(),
              r.stars(),
              reason(r)));
    }
    out.append("\n## Winning choice under stress (stars)\n\n");
    out.append("| Limit kW | Needs −10% | −5% | −2% | Base | +2% | +5% | +10% |\n");
    out.append("|---|---|---|---|---|---|---|---|\n");
    double[] factors = {0.90, 0.95, 0.98, 1, 1.02, 1.05, 1.10};
    for (double factor : factors) {
      double limit = BlockCase.LIMIT_W * factor;
      out.append(String.format(Locale.ROOT, "| %.2f |", limit / 1000));
      for (double needs : factors) {
        var result = BlockCase.simulate(Rule.LEAST_SLACK, 38, limit, needs);
        out.append(" ").append(result.stars()).append(" |");
      }
      out.append("\n");
    }
    return out.toString();
  }

  static String reason(Result r) {
    var causes = new ArrayList<String>();
    if (!r.connected()) {
      causes.add(
          String.format(
              Locale.ROOT,
              "the block exceeded its limit by %.2f kW",
              (r.peak().connectionW() - r.limitW()) / 1000));
    }
    var worst = r.largestDeficit();
    if (worst.missingWh() > 0) {
      causes.add(
          String.format(
              Locale.ROOT,
              "car %d left %.2f kWh short at %s because %s",
              worst.visit().id(),
              worst.missingWh() / 1000,
              time(worst.visit().departure()),
              cause(r, worst)));
    }
    if (!r.fair()) {
      var dearest =
          r.cars().stream().max(Comparator.comparingDouble(Car::pricePerKwh)).orElseThrow();
      causes.add(
          String.format(
              Locale.ROOT,
              "charging before 22:00 pushed car %d to %.3f price units/kWh",
              dearest.visit().id(),
              dearest.pricePerKwh()));
    }
    if (causes.isEmpty()) {
      return "Car 6 started before 22:00 so all eight finished within both limits.";
    }
    String sentence = String.join(" and ", causes);
    return Character.toUpperCase(sentence.charAt(0)) + sentence.substring(1) + ".";
  }

  private static String cause(Result r, Car car) {
    var visit = car.visit();
    double hours =
        (visit.departure() - Math.max(visit.arrival(), r.start())) * WorldTime.STEP_MINUTES / 60.0;
    double possible = hours * WorldPower.CHARGER_W * WorldPower.CHARGER_EFFICIENCY;
    if (r.rule() == Rule.EARLIEST) {
      long ahead = r.cars().stream().filter(c -> c.visit().departure() < visit.departure()).count();
      return String.format(Locale.ROOT, "%d departures due sooner took priority", ahead);
    }
    if (r.rule() == Rule.EQUAL) {
      return "equal shares gave it too little power";
    }
    return String.format(Locale.ROOT, "even full power could add only %.2f kWh", possible / 1000);
  }

  private static String time(int step) {
    return String.format(Locale.ROOT, "%02d:%02d", (12 + step / 4) % 24, step % 4 * 15);
  }
}
