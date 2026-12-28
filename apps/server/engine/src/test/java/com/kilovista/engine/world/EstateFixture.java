// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import java.util.List;

public final class EstateFixture {
  private EstateFixture() {}

  public static WorldEstate singleHouse(WorldEstate.House house) {
    return new WorldEstate(List.of(house), 1, new int[] {0}, WorldEstate.DEFAULT_SEED);
  }
}
