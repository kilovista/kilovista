// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import java.util.Objects;

public record PvParameter(PvParameterKind kind, double value) {
  public PvParameter {
    Objects.requireNonNull(kind, "kind").validate(value);
  }

  void requireKind(PvParameterKind expected) {
    if (kind != expected) {
      throw new IllegalArgumentException("Expected " + expected + ", got " + kind);
    }
  }
}
