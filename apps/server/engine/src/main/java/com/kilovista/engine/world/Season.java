// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Random;
import java.util.stream.Collectors;

/** Campaign days, ordered by adoption. */
public enum Season {
  AUTUMN("2026-11-07", 6),
  WINTER("2027-01-16", -4),
  SPRING("2027-05-15", 14),
  SUMMER("2027-07-17", 27);

  private static final double CLOUDY_MIDPOINT = .375;

  private static final Map<Season, List<Double>> CLEAR_SKY =
      Arrays.stream(values())
          .collect(
              Collectors.toUnmodifiableMap(
                  s -> s,
                  s -> ClearSky.clearSkyGhi(s.start(), WorldTime.STEP_SECONDS, WorldTime.STEPS)));

  private final Instant noon;

  private final double meanC;

  Season(String date, double meanC) {
    noon = LocalDate.parse(date).atTime(12, 0).atZone(WorldTime.ZONE).toInstant();
    this.meanC = meanC;
  }

  public Instant start() {
    return noon;
  }

  public double outdoorC(int step) {
    return meanC + 4 * StrictMath.cos(2 * Math.PI * (step - 12) / WorldTime.STEPS);
  }

  /** The winter stress draw applies its cold offset from 17:00 until 22:00. */
  public double outdoorC(int step, WorldDay day) {
    boolean snap = this == WINTER && day.offsetK() < -2;
    boolean evening = step >= 20 && step < WorldTime.NIGHT_STEP;
    return outdoorC(step) + (snap && !evening ? 0 : day.offsetK());
  }

  public double ghi(int step) {
    return Objects.requireNonNull(CLEAR_SKY.get(this)).get(step);
  }

  public WorldDay forecast() {
    return new WorldDay(0, 0.65, 0);
  }

  public WorldDay trial(long seed, int index, Campaign candidate) {
    return TrialDays.BASELINE.sample(seed, this, index, candidate);
  }

  public WorldDay draw(long seed, int index) {
    return draw(seed, index, Campaign.RIVERSIDE);
  }

  public WorldDay draw(long seed, int index, Campaign candidate) {
    var random = new Random(seed ^ (0x9E3779B97F4A7C15L * (noon.getEpochSecond() + index)));
    long arrivals = random.nextLong();
    return switch (index) {
      case 1 ->
          new WorldDay(
              random.nextDouble(-2, 2),
              random.nextDouble(0.3, 0.9),
              arrivals,
              random.nextDouble(0.8, 1));
      case 2 ->
          new WorldDay(
              this == WINTER ? -candidate.coldK() : highOffset(),
              random.nextDouble(0.25, 0.5),
              arrivals);
      case 3 -> new WorldDay(clearOffset(), 1, arrivals, candidate.tripLimit(this));
      default -> throw new IllegalArgumentException("Expected draw 1 through 3");
    };
  }

  public List<WorldDay> hardDays() {
    var campaign = Campaign.RIVERSIDE;
    double offset = this == WINTER ? -campaign.coldK() : highOffset();
    return List.of(
        new WorldDay(offset, CLOUDY_MIDPOINT, 0),
        new WorldDay(clearOffset(), 1, 0, campaign.tripLimit(this)));
  }

  private double highOffset() {
    return this == SUMMER ? 5 : 3;
  }

  private double clearOffset() {
    return switch (this) {
      case WINTER -> 2;
      case SUMMER -> -2;
      case AUTUMN -> -3;
      case SPRING -> 3;
    };
  }
}
