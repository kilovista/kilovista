// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

/**
 * Stable integer order for portion slicing, tuning and comparisons. The two low bits are the night
 * share and timer. Higher bits follow Finale.ITEMS.
 */
final class PlanCode {
  static final int ALL_NIGHT = 1;
  static final int SPREAD_BIT = 2;
  static final int MODES = 4;
  static final int SEASON_CODES = (CampaignPhysics.ALL + 1) * MODES;
  static final int SIZE = (FinalePhysics.ALL + 1) * MODES;

  // Only coordinators, insulation and timer choices affect the common load simulation.
  static final int SHARED = CampaignPhysics.BOTH | FinalePhysics.WALL_A | FinalePhysics.WALL_B;

  private PlanCode() {}

  static int mode(boolean full, boolean spread) {
    return (full ? ALL_NIGHT : 0) | (spread ? SPREAD_BIT : 0);
  }

  static int pack(int equipment, int mode) {
    return equipment * MODES + mode;
  }

  static int equipment(int code) {
    return code / MODES;
  }

  static boolean full(int code) {
    return (code & ALL_NIGHT) != 0;
  }

  static boolean spread(int code) {
    return (code & SPREAD_BIT) != 0;
  }

  static boolean coordinated(int equipment) {
    return (equipment & CampaignPhysics.BOTH) == CampaignPhysics.BOTH;
  }

  static boolean valid(int code) {
    return code >= 0 && code < SIZE && !(spread(code) && coordinated(equipment(code)));
  }

  static Finale unpack(int code) {
    if (!valid(code)) {
      throw new IllegalArgumentException("Invalid plan code");
    }
    return new Finale(equipment(code), full(code), spread(code));
  }

  static String name(int bit) {
    return switch (bit) {
      case ALL_NIGHT -> "night";
      case SPREAD_BIT -> "spread";
      default -> Finale.ITEMS.get(Integer.numberOfTrailingZeros(equipment(bit)));
    };
  }
}
