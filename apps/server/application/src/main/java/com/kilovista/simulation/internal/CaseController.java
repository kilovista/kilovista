// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.simulation.internal;

import com.kilovista.engine.WorldCases;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.WebRequest;

@RestController
final class CaseController {
  private static final String ROOT = "/api/v1/cases";

  private final SimulationResponses reads =
      new SimulationResponses(WorldCases.IDS.size() + 1, 4 * 1024 * 1024, 2);

  @GetMapping(ROOT)
  ResponseEntity<byte[]> list(WebRequest request) {
    return reads.get(request, "cases", () -> WorldCases.IDS);
  }

  @GetMapping(ROOT + "/{id}")
  ResponseEntity<?> replay(@PathVariable String id, WebRequest request) {
    if (!WorldCases.IDS.contains(id)) {
      return ResponseEntity.status(404).body(Map.of("code", "case-not-found"));
    }
    return reads.get(request, "case-" + id, () -> WorldCases.replay(id));
  }
}
