// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** API snapshots preserve the domain order when serialized or enumerated. */
final class Snapshots {
  private Snapshots() {}

  static <V> Map<String, V> ordered(Map<String, V> values) {
    return Collections.unmodifiableMap(new LinkedHashMap<>(values));
  }

  static <V> Map<String, List<V>> series(Map<String, List<V>> values) {
    var copy = new LinkedHashMap<String, List<V>>();
    values.forEach((key, items) -> copy.put(key, List.copyOf(items)));
    return Collections.unmodifiableMap(copy);
  }
}
