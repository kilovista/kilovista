// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import java.util.Objects;

public sealed interface PvDeltaT permits PvDeltaT.EspenakMeeus2007, PvDeltaT.Fixed {
  record EspenakMeeus2007() implements PvDeltaT {}

  record Fixed(PvParameter seconds) implements PvDeltaT {
    public Fixed {
      Objects.requireNonNull(seconds, "seconds").requireKind(PvParameterKind.DELTA_T_SECONDS);
    }
  }
}
