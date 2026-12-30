// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import com.kilovista.engine.RivalMatch;
import com.kilovista.engine.RivalMatch.Game;
import com.kilovista.engine.RivalMatch.Result;
import com.kilovista.engine.RivalMatch.Work;
import com.kilovista.result.api.JobResults;
import com.kilovista.result.api.RunStatus;
import io.micrometer.observation.Observation;
import io.micrometer.observation.ObservationRegistry;
import io.micrometer.observation.transport.ReceiverContext;
import io.micrometer.observation.transport.SenderContext;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Component
final class RivalRepository {
  static final JsonMapper JSON =
      JsonMapper.builder()
          .enable(
              DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES,
              DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES,
              DeserializationFeature.FAIL_ON_NULL_CREATOR_PROPERTIES)
          .build();

  private final JdbcTemplate jdbc;

  private final TransactionTemplate tx;

  private final JobResults results;

  private final ApplicationEventPublisher events;

  static final String TRACE = "traceparent";

  private final ObservationRegistry observations;

  private final RivalBroker broker;

  static final RivalMatch MATCH = new RivalMatch();

  RivalRepository(
      JdbcTemplate jdbc,
      PlatformTransactionManager manager,
      JobResults results,
      ApplicationEventPublisher events,
      RivalBroker broker,
      ObservationRegistry observations) {
    this.observations = observations;
    this.broker = broker;
    this.jdbc = jdbc;
    this.tx = new TransactionTemplate(manager);
    this.results = results;
    this.events = events;
  }

  record State(
      UUID id,
      String status,
      int round,
      int plansStart,
      int plansLeft,
      int bestSafe,
      int bestDays,
      int done,
      int total,
      String version,
      @Nullable JsonNode answer,
      @Nullable String failure) {
    int[] snapshot() {
      return new int[] {round, plansStart, plansLeft, bestSafe, bestDays};
    }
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

  @Nullable String traceparent(UUID id) {
    // A delayed publication may outlive its run.
    return jdbc.queryForObject(
        "SELECT max(traceparent) FROM rival_run WHERE run_id=?", String.class, id);
  }

  private UUID admit(String key, Game game, @Nullable String traceparent, boolean online) {
    jdbc.execute("SELECT pg_advisory_xact_lock(31928761)");
    var existing =
        jdbc.query(
            "SELECT run_id FROM rival_run WHERE request_key=? FOR UPDATE",
            (row, i) -> row.getObject(1, UUID.class),
            key);
    if (!existing.isEmpty()) {
      var id = existing.getFirst();
      if (!game(id).equals(game)) {
        throw new ResponseStatusException(HttpStatus.CONFLICT);
      }
      return id;
    }
    var id = results.enqueue();
    jdbc.update(
        "INSERT INTO rival_run(run_id,request_key,game,version,traceparent) VALUES (?,?,?,?,?)",
        id,
        key,
        JSON.writeValueAsString(game),
        RivalMatch.VERSION,
        traceparent);
    advance(id, game, List.of(), online);
    return id;
  }

  private Game game(UUID id) {
    return JSON.readValue(
        Objects.requireNonNull(
            jdbc.queryForObject("SELECT game FROM rival_run WHERE run_id=?", String.class, id)),
        Game.class);
  }

  State get(UUID id) {
    return jdbc
        .query(
            """
            SELECT * FROM rival_run JOIN run_state USING(run_id) WHERE run_id=?
            """,
            (row, i) -> {
              String answer = row.getString("answer");
              return new State(
                  id,
                  row.getString("status"),
                  row.getInt("round"),
                  row.getInt("plans_start"),
                  row.getInt("plans_left"),
                  row.getInt("best_safe"),
                  row.getInt("best_days"),
                  row.getInt("done"),
                  row.getInt("total"),
                  row.getString("version"),
                  answer == null ? null : JSON.readTree(answer),
                  row.getString("failure"));
            },
            id)
        .stream()
        .findFirst()
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
  }

  State cancel(UUID id) {
    return Objects.requireNonNull(
        tx.execute(
            ignored -> {
              if (results.lockActive(id)) {
                finish(id, RunStatus.CANCELLED, null, null);
              }
              return get(id);
            }));
  }

  private void finish(
      UUID id, RunStatus status, @Nullable String answer, @Nullable String failure) {
    results.finish(id, status);
    jdbc.update("UPDATE rival_run SET answer=?,failure=? WHERE run_id=?", answer, failure, id);
    jdbc.update("DELETE FROM rival_work WHERE run_id=?", id);
    var state = get(id);
    results.progress(id, state.snapshot(), state.done(), state.total());
  }

  void receive(String message, boolean dead) {
    var node = JSON.readTree(message);
    var id = UUID.fromString(node.path("id").asString());
    boolean online = broker.resolved();
    tx.executeWithoutResult(
        ignored -> {
          if (!results.lockActive(id)) {
            return;
          }
          var state = get(id);
          if (!RivalMatch.VERSION.equals(state.version())
              || !state.version().equals(node.path("version").asString())) {
            finish(id, RunStatus.FAILED, null, "Incompatible rival rules");
          } else if (dead) {
            finish(id, RunStatus.FAILED, null, "Portion failed after three attempts");
          } else if (state.round() == node.path("round").asInt()) {
            store(state, JSON.treeToValue(node, Result.class), message, online);
          }
        });
  }

  private void store(State state, Result result, String message, boolean online) {
    var id = state.id();
    if (result.portion() < 0
        || result.portion() >= state.total()
        || jdbc.update(
                """
          INSERT INTO rival_result VALUES (?,?,?,?) ON CONFLICT DO NOTHING
          """,
                id,
                state.round(),
                result.portion(),
                message)
            == 0) {
      return;
    }
    if (RunStatus.QUEUED.databaseValue().equals(state.status())) {
      results.start(id);
      results.progress(id, state.snapshot(), 0, state.total());
    }
    jdbc.update("UPDATE rival_run SET touched=now(),done=done+1 WHERE run_id=?", id);
    results.progress(id, state.snapshot(), state.done() + 1, state.total());
    if (state.done() + 1 == state.total()) {
      var rounds = new ArrayList<List<Result>>();
      for (int round = 1; round <= state.round(); round++) {
        rounds.add(
            jdbc.query(
                "SELECT result FROM rival_result WHERE run_id=? AND round=?",
                (row, i) -> JSON.readValue(row.getString(1), Result.class),
                id,
                round));
      }
      var context = new ReceiverContext<Map<String, String>>(Map::get);
      context.setCarrier(Map.of(TRACE, Objects.requireNonNullElse(traceparent(id), "")));
      Observation.createNotStarted("rival.choose", () -> context, observations)
          .contextualName("choose after round " + state.round())
          .highCardinalityKeyValue("rival.round", Integer.toString(state.round()))
          .observe(() -> advance(id, game(id), rounds, online));
    }
  }

  private void advance(UUID id, Game game, List<List<Result>> rounds, boolean online) {
    var step = MATCH.next(id, game, rounds);
    jdbc.update(
        "UPDATE rival_run SET plans_start=?,plans_left=?,best_safe=?,best_days=? WHERE run_id=?",
        step.start(),
        step.left(),
        step.bestSafe(),
        step.days(),
        id);
    if (step.answer().isPresent()) {
      finish(id, RunStatus.COMPLETED, JSON.writeValueAsString(step.answer().orElseThrow()), null);
      return;
    }
    jdbc.update(
        "UPDATE rival_run SET round=round+1,done=0,total=?,touched=now() WHERE run_id=?",
        step.work().size(),
        id);
    jdbc.batchUpdate(
        "INSERT INTO rival_work VALUES (?,?,?,?)",
        step.work().stream()
            .map(w -> new Object[] {id, w.round(), w.portion(), JSON.writeValueAsString(w)})
            .toList());
    if (online) {
      step.work().forEach(events::publishEvent);
    }
    results.progress(
        id,
        new int[] {rounds.size() + 1, step.start(), step.left(), step.bestSafe(), step.days()},
        0,
        step.work().size());
  }

  // RivalWorker skips records older than this two-minute reissue interval.
  @Scheduled(fixedDelay = 10000)
  void recover() {
    var ids =
        jdbc.query(
            """
            SELECT run_id FROM rival_run JOIN run_state USING(run_id)
            WHERE terminal_at IS NULL AND touched<=now()-interval '2 minutes'
            """,
            (row, i) -> row.getObject(1, UUID.class));
    if (ids.isEmpty() || !broker.resolved()) {
      return;
    }
    for (var id : ids) {
      tx.executeWithoutResult(ignored -> retry(id));
    }
  }

  private void retry(UUID id) {
    if (!results.lockActive(id)) {
      return;
    }
    if (jdbc.update(
            """
        UPDATE rival_run SET touched=now() WHERE run_id=? AND touched<=now()-interval '2 minutes'
        """,
            id)
        > 0) {
      jdbc.query(
              """
          SELECT task FROM rival_work JOIN rival_run USING(run_id,round)
          LEFT JOIN rival_result USING(run_id,round,portion)
          WHERE run_id=? AND result IS NULL
          """,
              (row, i) -> JSON.readValue(row.getString(1), Work.class),
              id)
          .forEach(events::publishEvent);
    }
  }
}
