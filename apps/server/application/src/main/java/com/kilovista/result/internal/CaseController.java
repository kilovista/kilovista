// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import com.kilovista.engine.WorldCases;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
final class CaseController {
  private static final String ROOT = "/api/v1/cases";

  private final Map<String, ResponseEntity<byte[]>> cache = new ConcurrentHashMap<>();

  @GetMapping(ROOT)
  ResponseEntity<byte[]> list() {
    return CampaignController.response(WorldCases.IDS);
  }

  @GetMapping(ROOT + "/{id}")
  ResponseEntity<?> replay(@PathVariable String id) {
    if (!WorldCases.IDS.contains(id)) {
      return ResponseEntity.status(404).body(Map.of("code", "case-not-found"));
    }
    return cache.computeIfAbsent(id, key -> CampaignController.response(WorldCases.replay(key)));
  }
}
