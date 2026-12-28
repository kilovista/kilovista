// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.world.WorldEstate;
import java.util.Random;

/** Estate A is the fixed reference. Separate streams keep B and C independent of each other. */
public final class WorldDistrict {
  public static final int HOUSES_B = 60;

  public static final int HOUSES = WorldEstate.DEFAULT_HOUSE_COUNT + HOUSES_B;

  public static final int TRANSFORMER_A_KVA = WorldEstate.TRANSFORMER_KVA;

  // Preserve the reference estate's 5 kVA per house.
  public static final int TRANSFORMER_B_KVA =
      TRANSFORMER_A_KVA * HOUSES_B / WorldEstate.DEFAULT_HOUSE_COUNT;

  // Seed 2026 gives about 732 kVA on arrival and 813 kVA at the common night start.
  public static final int SUBSTATION_KVA = 772;

  // Fixed stream offset selected for complementary arrival peaks in the reference district.
  private static final long STREAM_OFFSET = 13;

  public static final int BLOCK_LIMIT_KW = 250;

  private final long districtSeed;

  private final WorldEstate referenceEstate;

  private final WorldEstate secondEstate;

  private final ApartmentBlock apartments;

  private WorldDistrict(long districtSeed) {
    this.districtSeed = districtSeed;
    var random = new Random(districtSeed + STREAM_OFFSET);
    long secondSeed = random.nextLong();
    referenceEstate =
        WorldEstate.generate(WorldEstate.DEFAULT_SEED, WorldEstate.DEFAULT_HOUSE_COUNT);
    secondEstate = WorldEstate.generate(secondSeed, HOUSES_B);
    apartments = ApartmentBlock.generate(random.nextLong());
  }

  public static WorldDistrict generate(long districtSeed) {
    return new WorldDistrict(districtSeed);
  }

  public long seed() {
    return districtSeed;
  }

  public WorldEstate estateA() {
    return referenceEstate;
  }

  public WorldEstate estateB() {
    return secondEstate;
  }

  public ApartmentBlock block() {
    return apartments;
  }
}
