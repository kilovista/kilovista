// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.world.WorldEstate;
import com.kilovista.engine.world.WorldEstate.Car;
import java.util.Comparator;
import java.util.List;
import java.util.stream.IntStream;

/** Four flats per storey. Each group covers four consecutive storeys, bottom first. */
public record ApartmentBlock(long seed, List<List<Double>> floorGroupsW, List<Car> cars) {
  public static final int STOREYS = 12;

  public static final int FLATS = STOREYS * 4;

  public static final int CHARGERS = 8;

  public static final int PV_WP = 30_000;

  public static final int PLANT_W = 120_000;

  public ApartmentBlock {
    floorGroupsW = floorGroupsW.stream().map(List::copyOf).toList();
    cars = List.copyOf(cars);
  }

  static ApartmentBlock generate(long seed) {
    return generate(seed, CHARGERS);
  }

  static ApartmentBlock seasonal(long seed, double carShare) {
    return generate(seed, (int) Math.round(CHARGERS * carShare));
  }

  private static ApartmentBlock generate(long seed, int visits) {
    // Reuse the seeded daily shapes at 22% of house demand and sample eight ranked visits.
    var profiles = WorldEstate.generate(seed, FLATS).houses();
    var cars =
        profiles.stream()
            .flatMap(house -> house.car().stream())
            .sorted(Comparator.comparingInt(Car::nightRank))
            .limit(visits)
            .toList();
    var groups =
        IntStream.range(0, 3)
            .mapToObj(group -> groupLoad(profiles.subList(group * 16, group * 16 + 16)))
            .toList();
    return new ApartmentBlock(seed, groups, cars);
  }

  private static List<Double> groupLoad(List<WorldEstate.House> flats) {
    return IntStream.range(0, flats.getFirst().baseW().size())
        .mapToObj(step -> flats.stream().mapToDouble(flat -> flat.baseW().get(step) * 0.22).sum())
        .toList();
  }

  // The estate model holds ambient at 10 C for every hour of the estate day.
  // Linear heating demand from full electrical input at -10 C to zero at 18 C.
  static double heatPumpW(double outdoorC) {
    return PLANT_W * Math.clamp((18 - outdoorC) / 28, 0, 1);
  }
}
