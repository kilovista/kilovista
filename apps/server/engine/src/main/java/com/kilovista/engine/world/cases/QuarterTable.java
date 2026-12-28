// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.cases;

import com.kilovista.engine.world.cases.QuarterCase.Conditions;
import com.kilovista.engine.world.cases.QuarterCase.Result;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalTime;
import java.util.List;
import java.util.Locale;
import java.util.function.Predicate;

public final class QuarterTable {
  private static final int CHEAP_START = 22;

  private QuarterTable() {}

  public static void main(String[] args) throws IOException {
    var path = Path.of(args[0]);
    Files.createDirectories(path.getParent());
    Files.writeString(path, markdown());
  }

  static String markdown() {
    var out =
        new StringBuilder(
            """
        # The dearest quarter hour

        Starting early buys charging time at double the night price. Waiting leaves less
        time before heat-up. A small order saves rent but throttles the vans and risks
        an overrun. A large one releases charging power but costs money even when idle.

        ## Riverside bakery

        Warsaw noon on 1 November 2026 to noon on 1 December. Repeat one ordinary
        96-quarter schedule 29 times, then take a big order on night 30. Each return
        brings a fresh route requirement. No borrowing between nights. These authored
        ranges describe the game bakery and its routes. They are illustrative estimates.

        * One 17 kW deck oven on ordinary nights, two on the big order. Each draws
          full power at 03:00. One stays full until 04:00 then cycles at half to 08:00.
          With both in service the average per oven falls to 87.5% at 03:15, 75% at
          04:00 and 50% at 05:00 as the decks warm. Bread goes on sale at six.
          Cold storage averages 1–2 kW (second cabinet for the extra batch).
          LED lighting and the till add 0.8 kW from 06:00 to 18:00. On night 30
          an 11 kW dough mixer runs from 21:00 to 21:45 for three extra batches.
          This gives early starts a second load to share before the ovens come on.
        * Three identical 80 kWh vans return at 15:00. Each needs 42 or 69 kWh
          by 05:00 for the delivery run, about 140 or 230 km at 0.30 kWh/km.
          Equal thirds of 80% of positive spare power, capped at 11 kW AC each,
          leave a fifth for cycling loads. Average within a quarter, stop at full,
          store 90%. Fixed loads always run, even above the order.
        * WorldTime charges 1.20 price units/kWh except 0.60 from 22:00 to 06:00.
          Orders span a single oven to both ovens plus most charging. Monthly power
          costs 70 price units per ordered kW plus 25 per measured peak kW (DemandTariffEvaluator)
          and 20 per kW above the order once, on that same peak. Fictional game rates
          in tens of price units/kW, scaled against energy spend. Reserving 1 kW costs about
          117 cheap kWh, roughly four hours of use daily. No operator tariff assumed.

        Bread requires the peak within the paid order.
        Vans need the entire route by departure. Keep the bill below 11,000 price units,
        allowing 250 daily for energy and 3,500 monthly for power. Score before rounding.
        Show night 30, which beats every ordinary peak. Times mark quarter starts.
        Ready counts vans. Missing energy is fleet total, shared equally by A, B and C.
        Signed margins are order less peak, possible stored energy less route need
        (including unused time), and budget less total. Stars follow that order.

        | Start | Order kW | Peak kW | Time | Ready | Missing kWh | Energy | Power |
        """
                .stripTrailing());
    out.append(" Total | ΔkW | ΔkWh | ΔBill | Stars | Why |\n");
    out.append("|---".repeat(14)).append("|\n");
    var runs = QuarterCase.choices();
    for (var r : runs) {
      var peak = r.busy().peak();
      out.append(
          String.format(
              Locale.ROOT,
              "| %02d:00 | %d | %.2f | %s | %d | %.2f | %.2f | %.2f | %.2f |"
                  + " %+.2f | %+.2f | %+.2f | %s%s%s | %s |%n",
              r.hour(),
              r.orderKw(),
              peak.gridKw(),
              LocalTime.NOON.plusMinutes(15L * peak.index()),
              r.vans() ? 3 : 0,
              r.busy().unmetKwh(),
              r.energy(),
              r.power(),
              r.total(),
              r.orderKw() - peak.gridKw(),
              r.busy().marginKwh(),
              QuarterCase.BUDGET - r.total(),
              yn(r.bread()),
              yn(r.vans()),
              yn(r.bill()),
              reason(r)));
    }
    lossSummary(out, runs);
    out.append(
        """

        **Lesson.** Starting later saves on energy, but the vans need a larger order
        to finish when the ovens need power too.
        """);
    return out.toString();
  }

  private static String yn(boolean pass) {
    return pass ? "Y" : "N";
  }

  static String reason(Result r) {
    if (r.hour() == CHEAP_START) {
      return r.bread()
          ? "Ovens and vans share the same quarter hour, leaving the vans short."
          : "Ovens exceed the order, leaving waiting vans short in that same quarter hour.";
    }
    if (!r.bread()) {
      return r.vans()
          ? "Ovens exceed the order."
          : "Ovens exceed the order and charging time runs out.";
    }
    if (!r.vans()) {
      return "Charging time runs out before the vans can fill up.";
    }
    if (!r.bill()) {
      return r.orderKw() == 60
          ? "Reserved power costs too much."
          : "Evening charging exceeds the budget.";
    }
    return winningReason(r.hour());
  }

  private static String winningReason(int hour) {
    return switch (hour) {
      case 18 -> "Starting early fills the vans on a small order despite expensive evening energy.";
      case 19 -> "Waiting another hour saves energy costs while keeping the same small order.";
      default -> "A larger order lets the vans start later and finish during heat-up.";
    };
  }

  private static void lossSummary(StringBuilder out, List<Result> runs) {
    out.append(
        """

        ## Losses by star

        | Star | Lost of 60 | Lost alone |
        |---|---|---|
        """);
    losses(out, runs, "Bread", Result::bread);
    losses(out, runs, "Vans", Result::vans);
    losses(out, runs, "Bill", Result::bill);
    out.append(
        """

        Every 22:00 start loses vans. At 03:00 the ovens need power in the same
        quarter as the vans. The two smallest orders stop charging entirely then.
        Even at 60 kW the vans fall 15.53 kWh short despite having enough time
        for 207.9 kWh without ovens. A lower bill can mean undelivered energy.

        ## Separate stresses

        Energy scales both time bands together. Power scales all three kW rates.
        Reference is 19:00 at 40 kW.

        | Change | Winners | Reference stars | Peak kW | Spare kWh | Total |
        |---|---|---|---|---|---|
        """);
    stress(out, "Base", runs);
    for (double f : List.of(.95, 1.05)) {
      stress(out, "Ovens ×" + f, QuarterCase.choices(new Conditions(f, 1, 1, 1)));
      stress(out, "Routes ×" + f, QuarterCase.choices(new Conditions(1, f, 1, 1)));
      stress(out, "Energy ×" + f, QuarterCase.choices(new Conditions(1, 1, f, 1)));
      stress(out, "Day ×" + f, QuarterCase.choices(new Conditions(1, 1, f, 1, 1)));
      stress(out, "Night ×" + f, QuarterCase.choices(new Conditions(1, 1, 1, f, 1)));
      stress(out, "Energy and power ×" + f, QuarterCase.choices(new Conditions(1, 1, f, f)));
      stress(out, "Power ×" + f, QuarterCase.choices(new Conditions(1, 1, 1, f)));
    }
  }

  private static void losses(
      StringBuilder out, List<Result> runs, String name, Predicate<Result> star) {
    var lost = runs.stream().filter(star.negate()).toList();
    out.append("| ")
        .append(name)
        .append(" | ")
        .append(lost.size())
        .append(" | ")
        .append(lost.stream().filter(r -> r.stars() == 2).count())
        .append(" |\n");
  }

  private static void stress(StringBuilder out, String name, List<Result> runs) {
    var ref =
        runs.stream().filter(r -> r.hour() == 19 && r.orderKw() == 40).findFirst().orElseThrow();
    out.append(
        String.format(
            Locale.ROOT,
            "| %s | %d | %d | %.2f | %.2f | %.2f |%n",
            name,
            runs.stream().filter(r -> r.stars() == 3).count(),
            ref.stars(),
            ref.busy().peak().gridKw(),
            ref.busy().marginKwh(),
            ref.total()));
  }
}
