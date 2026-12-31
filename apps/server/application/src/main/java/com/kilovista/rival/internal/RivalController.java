// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import com.kilovista.engine.RivalMatch.Field;
import com.kilovista.engine.RivalMatch.Game;
import com.kilovista.engine.RivalMatch.InvalidGame;
import com.kilovista.result.api.JobProgress;
import com.kilovista.rival.internal.RivalRepository.State;
import jakarta.annotation.PreDestroy;
import java.net.URI;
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

  private static final String CODE = "code";

  private static final int PLAN_FIELDS = 3;
  private static final int GAME_FIELDS = 3;

  static final class BadId extends IllegalArgumentException {
    private static final long serialVersionUID = 1L;

    BadId() {}

    BadId(IllegalArgumentException cause) {
      super(cause);
    }
  }

  private final RivalCoordinator coordinator;

  private final JobProgress results;

  RivalController(RivalCoordinator coordinator, JobProgress results) {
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
        .location(URI.create(path))
        .body(Map.of("id", id, "links", Map.of("status", path, "progress", path + "/progress")));
  }

  @ExceptionHandler(RivalCapacity.Full.class)
  ResponseEntity<Map<String, String>> full() {
    return ResponseEntity.status(503)
        .header("Retry-After", "10")
        .body(Map.of(CODE, "campaign-rival-busy"));
  }

  @RestController
  static final class AdviceController {
    private final Semaphore adviceSlot = new Semaphore(1, true);
    private final ForkJoinPool pool = new ForkJoinPool(2);

    @PreDestroy
    void close() {
      pool.close();
    }

    @PostMapping(ROOT + "/advice")
    ResponseEntity<?> advice(@RequestBody JsonNode body) throws InterruptedException {
      Game game = parse(body);
      RivalCoordinator.MATCH.validate(game);
      if (!adviceSlot.tryAcquire(200, TimeUnit.MILLISECONDS)) {
        return ResponseEntity.status(503)
            .header("Retry-After", "1")
            .body(Map.of(CODE, "campaign-advice-busy"));
      }
      try {
        return ResponseEntity.ok(RivalCoordinator.MATCH.advice(game, pool));
      } finally {
        adviceSlot.release();
      }
    }

    @ExceptionHandler({
      InvalidGame.class,
      JacksonException.class,
      HttpMessageNotReadableException.class
    })
    ResponseEntity<Map<String, String>> invalid(Exception error) {
      return invalidGame(error);
    }
  }

  private static Game parse(JsonNode body) {
    var seasons = body.path("seasons");
    if (!seasons.isArray() || seasons.size() != Field.SEASONS.size()) {
      throw new InvalidGame(Field.GAME);
    }
    for (int i = 0; i < Field.SEASONS.size(); i++) {
      validate(seasons.path(i), Field.SEASONS.get(i));
    }
    validate(body.path("finale"), Field.FINALE);
    if (!body.path("seed").isInt()) {
      throw new InvalidGame(Field.SEED);
    }
    if (body.size() != GAME_FIELDS) {
      throw new InvalidGame(Field.GAME);
    }
    return RivalRepository.JSON.treeToValue(body, Game.class);
  }

  private static void validate(JsonNode plan, Field season) {
    var items = plan.path("items");
    if (plan.size() != PLAN_FIELDS
        || !items.isArray()
        || !items.valueStream().allMatch(JsonNode::isString)
        || !plan.path("night").isString()
        || !plan.path("timers").isString()) {
      throw new InvalidGame(season);
    }
  }

  @ExceptionHandler({
    InvalidGame.class,
    JacksonException.class,
    HttpMessageNotReadableException.class
  })
  ResponseEntity<Map<String, String>> invalid(Exception error) {
    return invalidGame(error);
  }

  private static ResponseEntity<Map<String, String>> invalidGame(Exception error) {
    return invalidField(
        error instanceof InvalidGame invalid ? invalid.field().name() : Field.GAME.name());
  }

  @ExceptionHandler(RivalCoordinator.InvalidKey.class)
  ResponseEntity<Map<String, String>> invalidKey() {
    return invalidField("KEY");
  }

  private static ResponseEntity<Map<String, String>> invalidField(String season) {
    return ResponseEntity.badRequest()
        .body(Map.of(CODE, "campaign-rival-invalid", "season", season));
  }

  @ExceptionHandler(BadId.class)
  ResponseEntity<Map<String, String>> invalidId() {
    return failure(400, "campaign-rival-id-invalid");
  }

  @ExceptionHandler(ProgressResponse.BadCursor.class)
  ResponseEntity<Map<String, String>> invalidCursor() {
    return failure(400, "campaign-rival-cursor-invalid");
  }

  @ExceptionHandler(RivalCoordinator.Conflict.class)
  ResponseEntity<Map<String, String>> conflict() {
    return failure(409, "campaign-rival-conflict");
  }

  @ExceptionHandler(RivalCoordinator.Missing.class)
  ResponseEntity<Map<String, String>> missing() {
    return failure(404, "campaign-rival-not-found");
  }

  private static ResponseEntity<Map<String, String>> failure(int status, String code) {
    return ResponseEntity.status(status)
        .contentType(MediaType.APPLICATION_JSON)
        .body(Map.of(CODE, code));
  }

  private static UUID runId(String id) {
    UUID value;
    try {
      value = UUID.fromString(id);
    } catch (IllegalArgumentException malformed) {
      throw new BadId(malformed);
    }
    if (!id.equalsIgnoreCase(value.toString())) {
      throw new BadId();
    }
    return value;
  }

  @GetMapping("/{id}")
  State get(@PathVariable String id) {
    return coordinator.get(runId(id));
  }

  @PostMapping("/{id}/cancel")
  State cancel(@PathVariable String id) {
    return coordinator.cancel(runId(id));
  }

  /** Compatibility for clients that predate the explicit cancellation endpoint. */
  @DeleteMapping("/{id}")
  State legacyCancel(@PathVariable String id) {
    return cancel(id);
  }

  @GetMapping(value = "/{id}/progress", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
  ResponseEntity<StreamingResponseBody> progress(
      @PathVariable String id,
      @RequestHeader(name = "Last-Event-ID", required = false) @Nullable String cursor) {
    var run = runId(id);
    coordinator.get(run);
    return ProgressResponse.response(results, run, cursor);
  }
}
