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
import com.kilovista.rival.internal.RivalRepository.Dispatch;
import com.kilovista.rival.internal.RivalRepository.State;
import io.kilovista.messaging.RivalMessages;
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
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;

/** Owns the transaction that admits a game, accepts a portion or advances a round. */
@Component
final class RivalCoordinator {
  static final class InvalidKey extends IllegalArgumentException {
    private static final long serialVersionUID = 1L;
  }

  static final class Conflict extends RuntimeException {
    private static final long serialVersionUID = 1L;
  }

  static final class Missing extends RuntimeException {
    private static final long serialVersionUID = 1L;
  }

  private final RivalRepository runs;
  private final RivalCapacity capacity;

  private final TransactionTemplate tx;

  private final JobResults results;

  private final ApplicationEventPublisher events;

  static final String TRACE = RivalMessages.TRACE;

  private final ObservationRegistry observations;

  private final RivalBroker broker;

  static final RivalMatch MATCH = new RivalMatch();

  RivalCoordinator(
      RivalRepository runs,
      RivalCapacity capacity,
      PlatformTransactionManager manager,
      JobResults results,
      ApplicationEventPublisher events,
      RivalBroker broker,
      ObservationRegistry observations) {
    this.observations = observations;
    this.broker = broker;
    this.runs = runs;
    this.capacity = capacity;
    this.tx = new TransactionTemplate(manager);
    this.results = results;
    this.events = events;
  }

  boolean available() {
    return broker.available();
  }

  UUID submit(String key, Game game) {
    if (key.isBlank() || key.length() > 128) {
      throw new InvalidKey();
    }
    MATCH.validate(game);
    var headers = new HashMap<String, String>();
    var context =
        new SenderContext<Map<String, String>>((ignored, name, value) -> headers.put(name, value));
    context.setCarrier(headers);
    return Observation.createNotStarted("rival.submit", () -> context, observations)
        .observe(
            () ->
                Objects.requireNonNull(
                    tx.execute(ignored -> admit(key, game, headers.get(TRACE)))));
  }

  private UUID admit(String key, Game game, @Nullable String traceparent) {
    var existing = runs.lockRequest(key);
    if (existing != null) {
      if (!runs.game(existing).equals(game)) {
        throw new Conflict();
      }
      return existing;
    }
    int slot = capacity.claim();
    var id = results.enqueue();
    runs.insert(id, key, game, traceparent);
    capacity.assign(slot, id);
    advance(id, game, List.of());
    return id;
  }

  State get(UUID id) {
    return runs.find(id).orElseThrow(Missing::new);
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
    capacity.release(id);
    var state = get(id);
    results.progress(id, state.snapshot(), state.done(), state.total());
    return state;
  }

  boolean receive(String message, boolean dead) {
    return receive(message, dead, 0);
  }

  boolean receive(String message, boolean dead, int attempt) {
    JsonNode node;
    UUID id;
    try {
      node = JSON.readTree(message);
      if (!node.path("id").isString()
          || !node.path("round").isInt()
          || !node.path("portion").isInt()
          || !node.path("version").isString()) {
        return false;
      }
      var identifier = node.path("id").asString();
      id = UUID.fromString(identifier);
      if (!id.toString().equalsIgnoreCase(identifier)) {
        return false;
      }
    } catch (JacksonException | IllegalArgumentException malformed) {
      // An unidentifiable message cannot settle an assignment. Recovery will reissue it.
      return false;
    }
    return Boolean.TRUE.equals(tx.execute(ignored -> accept(id, node, dead, attempt)));
  }

  private boolean accept(UUID id, JsonNode node, boolean dead, int attempt) {
    if (!results.lockActive(id)) {
      return true;
    }
    var task =
        runs.pending(id, node.path("round").asInt(), node.path("portion").asInt(), attempt, dead);
    if (task == null) {
      return true;
    }
    var state = get(id);
    if (!RivalMatch.VERSION.equals(state.version())
        || !state.version().equals(node.path("version").asString())) {
      finish(id, RunStatus.FAILED, null, "Incompatible rival rules");
    } else if (dead) {
      // The worker may have failed to decode the task itself. Only its identity is required.
      finish(id, RunStatus.FAILED, null, "Portion processing failed");
    } else {
      return store(state, JSON.readValue(task, Work.class), node);
    }
    return true;
  }

  private boolean store(State state, Work work, JsonNode node) {
    Result result;
    try {
      result = JSON.treeToValue(node, Result.class);
    } catch (JacksonException invalid) {
      // Keep the assignment pending for the recovery sweep.
      return false;
    }
    if (!work.accepts(result)) {
      return false;
    }
    if (!runs.store(result)) {
      return true;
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
          .observe(() -> advance(id, runs.game(id), rounds));
    }
    return true;
  }

  private void advance(UUID id, Game game, List<List<Result>> rounds) {
    var step = MATCH.next(id, game, rounds);
    runs.updateScore(id, step);
    if (step.answer().isPresent()) {
      finish(id, RunStatus.COMPLETED, JSON.writeValueAsString(step.answer().orElseThrow()), null);
      return;
    }
    runs.startRound(id, step.work());
    events.publishEvent(new Dispatch(id, rounds.size() + 1, 0));
    results.progress(
        id,
        new Snapshot(rounds.size() + 1, step.start(), step.left(), step.bestSafe(), step.days()),
        0,
        step.work().size());
  }

  // The outbox retries unacknowledged sends. Only reissue work already sent to Kafka.
  @Scheduled(fixedDelay = 10000)
  void sweep() {
    expire();
    if (available()) {
      recover();
    }
  }

  void expire() {
    for (var id : capacity.expired()) {
      var expired =
          tx.execute(
              ignored -> {
                if (!results.lockActive(id) || !capacity.stillExpired(id)) {
                  return false;
                }
                finish(id, RunStatus.FAILED, null, "Rival progress timed out");
                return true;
              });
      if (Boolean.TRUE.equals(expired)) {
        capacity.recordExpiry();
      }
    }
  }

  void recover() {
    for (var id : runs.stalled()) {
      tx.executeWithoutResult(
          ignored -> {
            if (results.lockActive(id)) {
              runs.claimRetry(id).ifPresent(events::publishEvent);
            }
          });
    }
  }
}
