// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import com.kilovista.engine.RivalMatch;
import com.kilovista.engine.RivalMatch.Game;
import com.kilovista.engine.RivalMatch.Result;
import com.kilovista.engine.RivalMatch.Step;
import com.kilovista.engine.RivalMatch.Work;
import com.kilovista.result.api.JobResults.Snapshot;
import io.kilovista.messaging.RivalMessages;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.support.DataAccessUtils;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Component
final class RivalRepository {
  private static final String ROUND = "round";
  static final JsonMapper JSON = RivalMessages.JSON;

  private static final String PENDING_SELECT =
      """
      SELECT task, portion, traceparent FROM rival_work JOIN rival_run USING(run_id,round)
      LEFT JOIN rival_result USING(run_id,round,portion)
      WHERE run_id=? AND result IS NULL
      """;

  private final JdbcTemplate jdbc;

  RivalRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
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
    Snapshot snapshot() {
      return new Snapshot(round, plansStart, plansLeft, bestSafe, bestDays);
    }
  }

  @Nullable String traceparent(UUID id) {
    // A delayed publication may outlive its run.
    return jdbc.queryForObject(
        "SELECT max(traceparent) FROM rival_run WHERE run_id=?", String.class, id);
  }

  @Nullable UUID lockRequest(String key) {
    // Serialize first use of a key even before its row exists. Always compare the full key.
    jdbc.queryForObject(
        "SELECT pg_advisory_xact_lock(hashtextextended(?, 31928761))", Object.class, key);
    return DataAccessUtils.singleResult(
        jdbc.queryForList(
            "SELECT run_id FROM rival_run WHERE request_key=? FOR UPDATE", UUID.class, key));
  }

  void insert(UUID id, String key, Game game, @Nullable String traceparent) {
    jdbc.update(
        "INSERT INTO rival_run(run_id,request_key,game,version,traceparent) VALUES (?,?,?,?,?)",
        id,
        key,
        JSON.writeValueAsString(game),
        RivalMatch.VERSION,
        traceparent);
  }

  Game game(UUID id) {
    return JSON.readValue(
        Objects.requireNonNull(
            jdbc.queryForObject("SELECT game FROM rival_run WHERE run_id=?", String.class, id)),
        Game.class);
  }

  Optional<State> find(UUID id) {
    return DataAccessUtils.optionalResult(
        jdbc.query(
            """
            SELECT status, round, plans_start, plans_left, best_safe, best_days, done, total,
                   version, answer, failure
            FROM rival_run JOIN run_state USING(run_id) WHERE run_id=?
            """,
            (row, i) -> {
              String answer = row.getString("answer");
              return new State(
                  id,
                  row.getString("status"),
                  row.getInt(ROUND),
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
            id));
  }

  void finish(UUID id, @Nullable String answer, @Nullable String failure) {
    jdbc.update(
        "UPDATE rival_run SET answer=?,failure=?,dispatched_at=NULL WHERE run_id=?",
        answer,
        failure,
        id);
    jdbc.update("DELETE FROM rival_work WHERE run_id=?", id);
  }

  // This and the recovery sweep use the same definition of an outstanding assignment.
  @Nullable String pending(UUID id, int round, int portion, int attempt, boolean dead) {
    // All attempts compute identical scores. Only the current attempt may report failure.
    return DataAccessUtils.singleResult(
        jdbc.query(
            PENDING_SELECT + " AND round=? AND portion=? AND (NOT ? OR attempt=?)",
            (row, index) -> row.getString("task"),
            id,
            round,
            portion,
            dead,
            attempt));
  }

  boolean store(Result result) {
    int inserted =
        jdbc.update(
            """
            INSERT INTO rival_result(run_id,round,portion,result)
            VALUES (?,?,?,?) ON CONFLICT DO NOTHING
            """,
            result.id(),
            result.round(),
            result.portion(),
            JSON.writeValueAsString(result));
    if (inserted == 0) {
      return false;
    }
    jdbc.update(
        "UPDATE rival_run SET progress_at=now(),touched=now(),done=done+1 WHERE run_id=?",
        result.id());
    return true;
  }

  List<List<Result>> rounds(UUID id, int count) {
    var rounds = new ArrayList<List<Result>>(count);
    for (int round = 0; round < count; round++) {
      rounds.add(new ArrayList<>());
    }
    jdbc.query(
        """
        SELECT round, result FROM rival_result
        WHERE run_id=? AND round<=? ORDER BY round,portion
        """,
        row -> {
          rounds
              .get(row.getInt(ROUND) - 1)
              .add(JSON.readValue(row.getString("result"), Result.class));
        },
        id,
        count);
    return rounds;
  }

  void updateScore(UUID id, Step step) {
    jdbc.update(
        "UPDATE rival_run SET plans_start=?,plans_left=?,best_safe=?,best_days=? WHERE run_id=?",
        step.start(),
        step.left(),
        step.bestSafe(),
        step.days(),
        id);
  }

  void startRound(UUID id, List<Work> work) {
    jdbc.update(
        """
        UPDATE rival_run SET round=round+1,done=0,total=?,touched=now(),
            dispatched_at=NULL,attempt=0 WHERE run_id=?
        """,
        work.size(),
        id);
    jdbc.batchUpdate(
        "INSERT INTO rival_work(run_id,round,portion,task) VALUES (?,?,?,?)",
        work.stream()
            .map(w -> new Object[] {id, w.round(), w.portion(), JSON.writeValueAsString(w)})
            .toList());
  }

  record Dispatch(UUID id, int round, int attempt) {}

  record Delivery(int portion, String task, @Nullable String traceparent) {}

  Set<Dispatch> waiting() {
    return Set.copyOf(
        jdbc.query(
            """
        SELECT run_id, round, attempt FROM rival_slot JOIN rival_run USING(run_id)
        WHERE dispatched_at IS NULL
        """,
            (row, index) ->
                new Dispatch(
                    row.getObject("run_id", UUID.class),
                    row.getInt(ROUND),
                    row.getInt("attempt"))));
  }

  List<Delivery> deliveries(Dispatch batch) {
    return jdbc.query(
        PENDING_SELECT
            + """
        AND round=? AND attempt=? AND dispatched_at IS NULL ORDER BY portion
        """,
        (row, index) ->
            new Delivery(
                row.getInt("portion"), row.getString("task"), row.getString("traceparent")),
        batch.id(),
        batch.round(),
        batch.attempt());
  }

  void dispatched(Dispatch batch) {
    jdbc.update(
        """
        UPDATE rival_run SET dispatched_at=now(), touched=now()
        WHERE run_id=? AND round=? AND attempt=? AND dispatched_at IS NULL
          AND EXISTS (SELECT FROM rival_work WHERE run_id=?)
        """,
        batch.id(),
        batch.round(),
        batch.attempt(),
        batch.id());
  }

  List<UUID> stalled() {
    return jdbc.query(
        """
        SELECT run_id FROM rival_run JOIN run_state USING(run_id)
        WHERE terminal_at IS NULL AND dispatched_at IS NOT NULL
          AND touched<=now()-interval '2 minutes'
        ORDER BY touched,run_id LIMIT 16
        """,
        (row, index) -> row.getObject("run_id", UUID.class));
  }

  Optional<Dispatch> claimRetry(UUID id) {
    return DataAccessUtils.optionalResult(
        jdbc.query(
            """
        UPDATE rival_run SET attempt=attempt+1, dispatched_at=NULL
        WHERE run_id=? AND dispatched_at IS NOT NULL AND touched<=now()-interval '2 minutes'
        RETURNING round, attempt
        """,
            (row, index) -> new Dispatch(id, row.getInt(ROUND), row.getInt("attempt")),
            id));
  }
}
