// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.simulation.internal;

import com.kilovista.engine.WorldDayView;
import java.util.Map;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.WebRequest;

@RestController
final class WorldDayController {
  static final String ROOT = "/api/v1/world/days/";

  static final int CAPACITY = 16;

  private static final Pattern KEY =
      Pattern.compile("(0|[1-9][0-9]?|100)-(synchronised|staggered|coordinated)-(0|25|50|75|100)");

  private final SimulationResponses reads = new SimulationResponses(CAPACITY, 4 * 1024 * 1024, 2);

  @GetMapping(ROOT + "{selection}")
  ResponseEntity<byte[]> day(@PathVariable String selection, WebRequest request) {
    return reads.get(request, "world-" + selection, prepare(selection));
  }

  static Supplier<WorldDayView> prepare(String selection) {
    var key = KEY.matcher(selection);
    if (!key.matches()) {
      throw new IllegalArgumentException("Invalid day selection");
    }
    return WorldDayView.prepare(
        Integer.parseInt(key.group(1)), key.group(2), Integer.parseInt(key.group(3)));
  }

  @ExceptionHandler(IllegalArgumentException.class)
  ResponseEntity<Map<String, String>> invalid() {
    return ResponseEntity.badRequest().body(Map.of("code", "world-day-invalid"));
  }
}
