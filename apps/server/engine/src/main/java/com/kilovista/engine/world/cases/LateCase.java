// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.cases;

import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.WorldEstate;
import com.kilovista.engine.world.WorldPower;
import com.kilovista.engine.world.WorldTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Random;
import java.util.function.Consumer;
import org.jspecify.annotations.Nullable;

/** The late return. Usable battery energy excludes the protected floor. */
public final class LateCase {
  static final List<Integer> HOURS = List.of(22, 23, 0, 1, 2);

  static final List<Integer> LEVELS = List.of(10, 13, 16, 19, 22);

  static final int RED = 10;

  static final int LIMIT = 10;

  static final int SAVING = 600;

  static final int CAPACITY = 32;

  static final long SEED = 20261222;

  static final Conditions BASE = new Conditions(1, 1, 1, 1, 1);

  private static final double DT = WorldTime.STEP_MINUTES / 60.0;

  private static final double EFF = WorldPower.CHARGER_EFFICIENCY;

  private static final double POWER = WorldPower.CHARGER_W / 1000;

  private static final List<Double> HOME =
      WorldEstate.generate(WorldEstate.DEFAULT_SEED, WorldEstate.DEFAULT_HOUSE_COUNT)
          .houses()
          .get(11)
          .baseW();

  private LateCase() {}

  record Conditions(double trip, double house, double day, double night, double calls) {
    double load(int i, boolean cold) {
      double boiler = i >= 40 && i < 48 ? 3 : 0;
      double heating = cold && i >= 48 && i < 60 ? (15 - i / 4) * .5 : 0;
      return house * (HOME.get(i) / 1000 + boiler + heating);
    }

    double rate(int i) {
      return WorldTime.ratePerKwh(i)
          * (i >= WorldTime.NIGHT_STEP && i < WorldTime.DAY_STEP ? night : day);
    }
  }

  public record Evening(double degrees, int call, double distance) {
    boolean cold() {
      return degrees < -4;
    }
  }

  static List<Evening> evenings(long seed, Conditions c) {
    var random = new Random(seed);
    var days = new ArrayList<Evening>();
    for (int i = 0; i < 365; i++) {
      double temp = Season.WINTER.outdoorC(24) - (random.nextDouble() < .3 ? 5 : 0);
      boolean called = random.nextDouble() < (temp < -4 ? .44 : .22) * c.calls();
      int step = 20 + random.nextInt(44);
      double distance = random.nextDouble() < .6 ? 75 : 60;
      days.add(new Evening(temp, called ? step : 96, called ? distance : 0));
    }
    return List.copyOf(days);
  }

  public record Night(
      int number,
      Evening evening,
      double initial,
      double publicKwh,
      double atCall,
      double gridKwh,
      double supplied,
      double morning,
      double margin,
      int marginStep,
      double peak,
      int step,
      double cost) {
    boolean ready() {
      return margin >= -1e-9;
    }
  }

  public record Result(
      int hour, int level, List<Night> nights, double saving, Conditions conditions) {
    public Result {
      nights = List.copyOf(nights);
    }

    public long red() {
      return nights.stream().filter(n -> !n.ready()).count();
    }

    public Night worst() {
      return nights.stream().min(Comparator.comparingDouble(Night::margin)).orElseThrow();
    }

    public Night peak() {
      return nights.stream().max(Comparator.comparingDouble(Night::peak)).orElseThrow();
    }

    public boolean ready() {
      return red() <= RED;
    }

    public boolean connection() {
      return peak().peak() <= LIMIT;
    }

    public boolean saves() {
      return saving >= SAVING;
    }

    public int stars() {
      return (ready() ? 1 : 0) + (connection() ? 1 : 0) + (saves() ? 1 : 0);
    }

    public String reason() {
      if (ready() && connection() && saves()) {
        return "The reserve covers enough trips and charging starts after the boiler stops.";
      }
      var failures = new ArrayList<String>();
      if (!ready()) {
        failures.add("calls leave too little energy");
      }
      if (!connection()) {
        failures.add("charging overlaps the boiler");
      }
      if (!saves()) {
        failures.add("savings fall short");
      }
      String why = String.join(" and ", failures);
      return Character.toUpperCase(why.charAt(0)) + why.substring(1) + ".";
    }
  }

  public static List<Result> choices() {
    return choices(SEED, BASE);
  }

  static List<Result> choices(long seed, Conditions c) {
    var days = evenings(seed, c);
    return HOURS.stream().flatMap(h -> hour(h, days, c).stream()).toList();
  }

  static List<Result> hour(int hour, List<Evening> days, Conditions c) {
    var baseline = run(hour, CAPACITY, days, c);
    double cost = total(baseline, c);
    return LEVELS.stream()
        .map(
            level -> {
              var nights = run(hour, level, days, c);
              return new Result(hour, level, nights, cost - total(nights, c), c);
            })
        .toList();
  }

  private static double total(List<Night> nights, Conditions c) {
    return nights.stream().mapToDouble(Night::cost).sum()
        + (CAPACITY - nights.getLast().morning()) * c.rate(48) / EFF;
  }

  static List<Night> run(int hour, int level, List<Evening> days, Conditions c) {
    var nights = new ArrayList<Night>();
    double initial = CAPACITY;
    int start = Math.floorMod(hour - 12, 24) * 4;
    for (var day : days) {
      var night = new Visit(initial, day, c).simulate(nights.size() + 1, start, level);
      nights.add(night);
      initial = night.morning();
    }
    return List.copyOf(nights);
  }

  record Frame(double houseKw, double carKw, double batteryKwh) {}

  static List<Frame> replay(Result result) {
    var night = result.worst();
    var visit = new Visit(night.initial(), night.evening(), result.conditions());
    var frames = new ArrayList<Frame>();
    visit.simulate(
        night.number(), Math.floorMod(result.hour() - 12, 24) * 4, result.level(), frames::add);
    return List.copyOf(frames);
  }

  private static final class Visit {
    private final double initial;

    private final Evening evening;

    private final Conditions conditions;

    private double battery;

    private double publicKwh;

    private double grid;

    private double supplied;

    private double peak;

    private int step;

    // With no call, only the morning margin can bind.
    private double atCall = CAPACITY;

    Visit(double initial, Evening evening, Conditions conditions) {
      this.initial = initial;
      this.evening = evening;
      this.conditions = conditions;
      battery = initial;
      drive(10 * conditions.trip());
    }

    private void drive(double need) {
      publicKwh += Math.max(0, need - battery);
      battery = Math.max(0, battery - need);
    }

    Night simulate(int number, int start, int level) {
      return simulate(number, start, level, null);
    }

    Night simulate(int number, int start, int level, @Nullable Consumer<Frame> trace) {
      double callEnergy = evening.distance() * .2 * conditions.trip();
      for (int i = 0; i < 96; i++) {
        if (i == evening.call()) {
          atCall = battery;
          drive(callEnergy);
        }
        double home = conditions.load(i, evening.cold());
        double car = exchange(i, start, level, home);
        if (trace != null) {
          trace.accept(new Frame(home, car, battery));
        }
        double load = home + car;
        if (load > peak) {
          peak = load;
          step = i;
        }
      }
      double callMargin = atCall - callEnergy;
      double morningMargin = battery - 10 * conditions.trip();
      boolean atDeparture = evening.call() < WorldTime.STEPS && callMargin <= morningMargin;
      double margin = atDeparture ? callMargin : morningMargin;
      int marginStep = atDeparture ? evening.call() : WorldTime.DAY_STEP;
      // Household purchases cancel. All discharge is daytime and all charging is overnight.
      double cost = publicKwh * 4 + grid * conditions.rate(48) - supplied * conditions.rate(20);
      return new Night(
          number,
          evening,
          initial,
          publicKwh,
          atCall,
          grid,
          supplied,
          battery,
          margin,
          marginStep,
          peak,
          step,
          cost);
    }

    private double exchange(int i, int start, int level, double home) {
      if (i >= evening.call() && i < evening.call() + 8) {
        return 0;
      }
      if (i >= 20 && i < WorldTime.NIGHT_STEP) {
        double kw = Math.min(Math.min(home, POWER), Math.max(0, battery - level) * EFF / DT);
        battery -= kw * DT / EFF;
        supplied += kw * DT;
        return -kw;
      }
      if (i >= start && i < WorldTime.DAY_STEP) {
        double kw = Math.min(POWER, (CAPACITY - battery) / (DT * EFF));
        battery = Math.min(CAPACITY, battery + kw * DT * EFF);
        grid += kw * DT;
        return kw;
      }
      return 0;
    }
  }
}
