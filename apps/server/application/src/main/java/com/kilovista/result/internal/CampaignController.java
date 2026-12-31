// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import com.kilovista.engine.WorldCampaign;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.DigestUtils;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import tools.jackson.databind.json.JsonMapper;

@RestController
final class CampaignController {
  static final String ROOT = "/api/v1/campaign";

  private static final JsonMapper JSON = JsonMapper.builder().build();

  private final WorldCampaign planner = new WorldCampaign();

  @GetMapping(ROOT + "/tutorial")
  ResponseEntity<byte[]> tutorial() {
    return response(WorldCampaign.tutorial());
  }

  @GetMapping(ROOT + "/weather")
  ResponseEntity<byte[]> weather(@RequestParam int seed) {
    return response(WorldCampaign.weather(positive(seed)));
  }

  @GetMapping(ROOT + "/rules")
  ResponseEntity<byte[]> rules() {
    return response(WorldCampaign.rules());
  }

  @GetMapping(ROOT + "/plans/{plan}")
  ResponseEntity<byte[]> plan(@PathVariable String plan) {
    var settings = WorldCampaign.Settings.parse(plan);
    return response(
        planner.plan(settings.season(), settings.items(), settings.full(), settings.spread()));
  }

  @GetMapping(ROOT + "/finales/{plan}")
  ResponseEntity<byte[]> finale(@PathVariable String plan, @RequestParam int seed) {
    return response(WorldCampaign.finale(plan, positive(seed)));
  }

  @GetMapping(ROOT + "/finales/{plan}/days/{number}")
  ResponseEntity<byte[]> finaleDay(
      @PathVariable String plan, @PathVariable String number, @RequestParam int seed) {
    return response(WorldCampaign.finaleDay(plan, Integer.parseInt(number), positive(seed)));
  }

  private static int positive(int seed) {
    if (seed <= 0) {
      throw new IllegalArgumentException("Invalid seed");
    }
    return seed;
  }

  static ResponseEntity<byte[]> response(Object value) {
    var body = JSON.writeValueAsBytes(value);
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noCache())
        .eTag(DigestUtils.md5DigestAsHex(body))
        .contentType(MediaType.APPLICATION_JSON)
        .body(body);
  }

  @ExceptionHandler({
    IllegalArgumentException.class,
    MissingServletRequestParameterException.class,
    MethodArgumentTypeMismatchException.class
  })
  ResponseEntity<Map<String, String>> invalid() {
    return ResponseEntity.badRequest().body(Map.of("code", "campaign-plan-invalid"));
  }
}
