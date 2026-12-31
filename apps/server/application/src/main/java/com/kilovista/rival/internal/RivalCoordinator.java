// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import static com.kilovista.rival.internal.RivalRepository.JSON;

import com.kilovista.engine.RivalMatch;
import com.kilovista.engine.RivalMatch.Game;
import com.kilovista.engine.RivalMatch.Result;
import com.kilovista.engine.RivalMatch.Work;
import com.kilovista.result.api.JobResults;
import com.kilovista.result.api.JobResults.Snapshot;
import com.kilovista.result.api.RunStatus;
import com.kilovista.rival.internal.RivalRepository.State;
import io.micrometer.observation.Observation;
import io.micrometer.observation.ObservationRegistry;
import io.micrometer.observation.transport.ReceiverContext;
import io.micrometer.observation.transport.SenderContext;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;

/** Owns the transaction that admits a game, accepts a portion or advances a round. */
@Component
final class RivalCoordinator {
  private final RivalRepository runs;

  private final TransactionTemplate tx;

  private final JobResults results;

  private final ApplicationEventPublisher events;

  static final String TRACE = "traceparent";

  private final ObservationRegistry observations;

  private final RivalBroker broker;

  static final RivalMatch MATCH = new RivalMatch();

  RivalCoordinator(
      RivalRepository runs,
      PlatformTransactionManager manager,
      JobResults results,
      ApplicationEventPublisher events,
      RivalBroker broker,
      ObservationRegistry observations) {
    this.observations = observations;
    this.broker = broker;
    this.runs = runs;
    this.tx = new TransactionTemplate(manager);
    this.results = results;
    this.events = events;
  }

  boolean available() {
    return broker.available();
  }

  UUID submit(String key, Game game) {
    if (key.isBlank() || key.length() > 128) {
      throw new IllegalArgumentException("KEY");
    }
    MATCH.validate(game);
    var headers = new HashMap<String, String>();
    var context =
        new SenderContext<Map<String, String>>((ignored, name, value) -> headers.put(name, value));
    context.setCarrier(headers);
    // Looking up the broker can be slow, so it happens before the transaction takes its locks.
    boolean online = broker.resolved();
    return Observation.createNotStarted("rival.submit", () -> context, observations)
        .observe(
            () ->
                Objects.requireNonNull(
                    tx.execute(ignored -> admit(key, game, headers.get(TRACE), online))));
  }

  private UUID admit(String key, Game game, @Nullable String traceparent, boolean online) {
    var existing = runs.lockRequest(key);
    if (existing != null) {
      if (!runs.game(existing).equals(game)) {
        throw new ResponseStatusException(HttpStatus.CONFLICT);
      }
      return existing;
    }
    var id = results.enqueue();
    runs.insert(id, key, game, traceparent);
    advance(id, game, List.of(), online);
    return id;
  }

  State get(UUID id) {
    return runs.find(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
  }

  State cancel(UUID id) {
    return Objects.requireNonNull(
        tx.execute(
            ignored ->
                results.lockActive(id) ? finish(id, RunStatus.CANCELLED, null, null) : get(id)));
  }

  private State finish(
      UUID id, RunStatus status, @Nullable String answer, @Nullable String failure) {
    results.finish(id, status);
    runs.finish(id, answer, failure);
    var state = get(id);
    results.progress(id, state.snapshot(), state.done(), state.total());
    return state;
  }

  void receive(String message, boolean dead) {
    JsonNode node;
    UUID id;
    try {
      node = JSON.readTree(message);
      if (!node.path("id").isString()
          || !node.path("round").isInt()
          || !node.path("portion").isInt()
          || !node.path("version").isString()) {
        return;
      }
      id = UUID.fromString(node.path("id").asString());
    } catch (JacksonException | IllegalArgumentException malformed) {
      // An unidentifiable message cannot settle an assignment. Recovery will reissue it.
      return;
    }
    boolean online = broker.resolved();
    tx.executeWithoutResult(ignored -> accept(id, node, dead, online));
  }

  private void accept(UUID id, JsonNode node, boolean dead, boolean online) {
    if (!results.lockActive(id)) {
      return;
    }
    var task = runs.pending(id, node.path("round").asInt(), node.path("portion").asInt());
    if (task == null) {
      return;
    }
    var state = get(id);
    if (!RivalMatch.VERSION.equals(state.version())
        || !state.version().equals(node.path("version").asString())) {
      finish(id, RunStatus.FAILED, null, "Incompatible rival rules");
    } else if (dead) {
      // The worker may have failed to decode the task itself. Only its identity is required.
      finish(id, RunStatus.FAILED, null, "Portion failed after three attempts");
    } else {
      store(state, JSON.readValue(task, Work.class), node, online);
    }
  }

  private void store(State state, Work work, JsonNode node, boolean online) {
    Result result;
    try {
      result = JSON.treeToValue(node, Result.class);
    } catch (JacksonException invalid) {
      // Keep the assignment pending for the recovery sweep.
      return;
    }
    if (!work.accepts(result) || !runs.store(result)) {
      return;
    }
    var id = state.id();
    if (RunStatus.QUEUED.databaseValue().equals(state.status())) {
      results.start(id);
      results.progress(id, state.snapshot(), 0, state.total());
    }
    int done = state.done() + 1;
    results.progress(id, state.snapshot(), done, state.total());
    if (done == state.total()) {
      var rounds = runs.rounds(id, state.round());
      var context = new ReceiverContext<Map<String, String>>(Map::get);
      context.setCarrier(Map.of(TRACE, Objects.requireNonNullElse(runs.traceparent(id), "")));
      Observation.createNotStarted("rival.choose", () -> context, observations)
          .contextualName("choose after round " + state.round())
          .highCardinalityKeyValue("rival.round", Integer.toString(state.round()))
          .observe(() -> advance(id, runs.game(id), rounds, online));
    }
  }

  private void advance(UUID id, Game game, List<List<Result>> rounds, boolean online) {
    var step = MATCH.next(id, game, rounds);
    runs.updateScore(id, step);
    if (step.answer().isPresent()) {
      finish(id, RunStatus.COMPLETED, JSON.writeValueAsString(step.answer().orElseThrow()), null);
      return;
    }
    runs.startRound(id, step.work());
    if (online) {
      step.work().forEach(events::publishEvent);
    }
    results.progress(
        id,
        new Snapshot(rounds.size() + 1, step.start(), step.left(), step.bestSafe(), step.days()),
        0,
        step.work().size());
  }

  // RivalWorker skips records older than this two-minute reissue interval.
  @Scheduled(fixedDelay = 10000)
  void recover() {
    var ids = runs.stalled();
    if (ids.isEmpty() || !broker.resolved()) {
      return;
    }
    for (var id : ids) {
      tx.executeWithoutResult(
          ignored -> {
            if (results.lockActive(id)) {
              runs.claimRetry(id).forEach(events::publishEvent);
            }
          });
    }
  }
}
