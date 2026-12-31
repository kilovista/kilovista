// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import com.kilovista.engine.RivalMatch.Game;
import com.kilovista.result.api.JobResults;
import com.kilovista.rival.internal.RivalRepository.State;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ForkJoinPool;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import org.jspecify.annotations.Nullable;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping(RivalController.ROOT)
final class RivalController {
  static final String ROOT = "/api/v1/campaign/rivals";

  private static final int PLAN_FIELDS = 3;

  private final RivalCoordinator coordinator;

  private final JobResults results;

  RivalController(RivalCoordinator coordinator, JobResults results) {
    this.coordinator = coordinator;
    this.results = results;
  }

  @GetMapping("/availability")
  Map<String, Boolean> availability() {
    return Map.of("available", coordinator.available());
  }

  @PostMapping
  ResponseEntity<Map<String, Object>> submit(
      @RequestHeader(value = "Idempotency-Key", defaultValue = "") String key,
      @RequestBody JsonNode body) {
    var id = coordinator.submit(key, parse(body));
    var path = ROOT + "/" + id;
    return ResponseEntity.accepted()
        .body(Map.of("id", id, "links", Map.of("status", path, "progress", path + "/progress")));
  }

  @RestController
  static final class AdviceController {
    private final Semaphore adviceSlot = new Semaphore(1, true);

    @PostMapping(ROOT + "/advice")
    ResponseEntity<?> advice(@RequestBody JsonNode body) throws InterruptedException {
      if (!adviceSlot.tryAcquire(200, TimeUnit.MILLISECONDS)) {
        return ResponseEntity.status(503).body(Map.of("code", "campaign-advice-busy"));
      }
      try (var pool = new ForkJoinPool(2)) {
        return ResponseEntity.ok(RivalCoordinator.MATCH.advice(parse(body), pool));
      } finally {
        adviceSlot.release();
      }
    }

    @ExceptionHandler({
      IllegalArgumentException.class,
      JacksonException.class,
      HttpMessageNotReadableException.class
    })
    ResponseEntity<Map<String, String>> invalid(Exception error) {
      return invalidGame(error);
    }
  }

  private static Game parse(JsonNode body) {
    var seasons = body.path("seasons");
    var names = List.of("AUTUMN", "WINTER", "SPRING", "SUMMER");
    for (int i = 0; i < names.size(); i++) {
      validate(seasons.path(i), names.get(i));
    }
    validate(body.path("finale"), "FINALE");
    if (!body.path("seed").isInt()) {
      throw new IllegalArgumentException("SEED");
    }
    return RivalRepository.JSON.treeToValue(body, Game.class);
  }

  private static void validate(JsonNode plan, String season) {
    var items = plan.path("items");
    if (plan.size() != PLAN_FIELDS
        || !items.isArray()
        || !items.valueStream().allMatch(JsonNode::isString)
        || !plan.path("night").isString()
        || !plan.path("timers").isString()) {
      throw new IllegalArgumentException(season);
    }
  }

  @ExceptionHandler({
    IllegalArgumentException.class,
    JacksonException.class,
    HttpMessageNotReadableException.class
  })
  ResponseEntity<Map<String, String>> invalid(Exception error) {
    return invalidGame(error);
  }

  private static ResponseEntity<Map<String, String>> invalidGame(Exception error) {
    String field = error instanceof IllegalArgumentException ? error.getMessage() : null;
    var season =
        switch (field) {
          case "AUTUMN", "WINTER", "SPRING", "SUMMER", "FINALE", "SEED", "KEY" -> field;
          case null, default -> "GAME";
        };
    return ResponseEntity.badRequest()
        .body(Map.of("code", "campaign-rival-invalid", "season", season));
  }

  @GetMapping("/{id}")
  State get(@PathVariable UUID id) {
    return coordinator.get(id);
  }

  @DeleteMapping("/{id}")
  State cancel(@PathVariable UUID id) {
    return coordinator.cancel(id);
  }

  @GetMapping(value = "/{id}/progress", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
  ResponseEntity<StreamingResponseBody> progress(
      @PathVariable UUID id,
      @RequestHeader(name = "Last-Event-ID", required = false) @Nullable String cursor) {
    coordinator.get(id);
    return results.stream(id, cursor);
  }
}
