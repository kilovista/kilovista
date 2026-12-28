// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import com.kilovista.engine.WorldDayView;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.SequencedMap;
import java.util.regex.Pattern;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.DigestUtils;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.json.JsonMapper;

@RestController
final class WorldDayController {
  static final String ROOT = "/api/v1/world/days/";

  static final int CAPACITY = 16;

  private static final Pattern KEY =
      Pattern.compile("(0|[1-9][0-9]?|100)-(synchronised|staggered|coordinated)-(0|25|50|75|100)");

  private static final JsonMapper JSON = JsonMapper.builder().build();

  private final SequencedMap<String, ResponseEntity<byte[]>> days =
      new LinkedHashMap<>(CAPACITY, 0.75f, true);

  // Serialize misses too, bounding simultaneous simulations and avoiding duplicate work.
  @GetMapping(ROOT + "{selection}")
  synchronized ResponseEntity<byte[]> day(@PathVariable String selection) {
    var cached = days.get(selection);
    if (cached != null) {
      return cached;
    }
    var key = KEY.matcher(selection);
    if (!key.matches()) {
      throw new IllegalArgumentException("Invalid day selection");
    }
    var day =
        WorldDayView.simulate(
            Integer.parseInt(key.group(1)), key.group(2), Integer.parseInt(key.group(3)));
    var body = JSON.writeValueAsBytes(day);
    var response =
        ResponseEntity.ok()
            .cacheControl(CacheControl.noCache())
            .eTag(DigestUtils.md5DigestAsHex(body))
            .contentType(MediaType.APPLICATION_JSON)
            .body(body);
    if (days.size() == CAPACITY) {
      days.pollFirstEntry();
    }
    days.put(selection, response);
    return response;
  }

  @ExceptionHandler(IllegalArgumentException.class)
  ResponseEntity<Map<String, String>> invalid() {
    return ResponseEntity.badRequest().body(Map.of("code", "world-day-invalid"));
  }
}
