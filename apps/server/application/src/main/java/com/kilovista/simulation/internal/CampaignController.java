// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.simulation.internal;

import com.kilovista.engine.WorldCampaign;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

@RestController
final class CampaignController {
  static final String ROOT = "/api/v1/campaign";

  private final SimulationResponses reads = new SimulationResponses(96, 8 * 1024 * 1024, 3);

  private final WorldCampaign planner = new WorldCampaign();

  @GetMapping(ROOT + "/tutorial")
  ResponseEntity<byte[]> tutorial(WebRequest request) {
    return reads.get(request, "tutorial", WorldCampaign::tutorial);
  }

  @GetMapping(ROOT + "/weather")
  ResponseEntity<byte[]> weather(@RequestParam int seed, WebRequest request) {
    return reads.get(request, "weather-" + positive(seed), () -> WorldCampaign.weather(seed));
  }

  @GetMapping(ROOT + "/rules")
  ResponseEntity<byte[]> rules(WebRequest request) {
    return reads.get(request, "rules", WorldCampaign::rules);
  }

  @GetMapping(ROOT + "/plans/{plan}")
  ResponseEntity<byte[]> plan(@PathVariable String plan, WebRequest request) {
    var settings = WorldCampaign.Settings.parse(plan);
    return reads.get(
        request,
        "plan-" + settings.identity(),
        () ->
            planner.plan(settings.season(), settings.items(), settings.full(), settings.spread()));
  }

  @GetMapping(ROOT + "/finales/{plan}/forecast")
  ResponseEntity<byte[]> forecast(@PathVariable String plan, WebRequest request) {
    return reads.get(
        request, "forecast-" + WorldCampaign.finaleCode(plan), () -> WorldCampaign.forecast(plan));
  }

  @GetMapping(ROOT + "/finales/{plan}")
  ResponseEntity<byte[]> finale(
      @PathVariable String plan, @RequestParam int seed, WebRequest request) {
    return reads.get(
        request,
        "summary-" + WorldCampaign.finaleCode(plan) + "-" + positive(seed),
        () -> WorldCampaign.finale(plan, seed));
  }

  @GetMapping(ROOT + "/finales/{plan}/days/{number}")
  ResponseEntity<byte[]> finaleDay(
      @PathVariable String plan,
      @PathVariable String number,
      @RequestParam int seed,
      WebRequest request) {
    int day = Integer.parseInt(number);
    if (day < 1 || day > WorldCampaign.FINALE_DAYS) {
      throw new IllegalArgumentException("Invalid day");
    }
    String key = "day-" + WorldCampaign.finaleCode(plan) + "-" + positive(seed) + "-" + day;
    return reads.get(request, key, () -> WorldCampaign.finaleDay(plan, day, seed));
  }

  private static int positive(int seed) {
    if (seed <= 0) {
      throw new IllegalArgumentException("Invalid seed");
    }
    return seed;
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
