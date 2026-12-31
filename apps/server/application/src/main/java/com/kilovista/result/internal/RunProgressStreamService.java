// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import com.kilovista.result.api.JobResults.Snapshot;
import com.kilovista.result.api.RunStatus;
import com.kilovista.result.internal.RunProgressRepository.CursorState;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.context.event.ContextClosedEvent;
import org.springframework.context.event.EventListener;
import tools.jackson.databind.json.JsonMapper;

/** Replays committed progress, then polls for newly committed snapshots. */
final class RunProgressStreamService {
  private static final JsonMapper JSON = JsonMapper.builder().build();

  private static final int PAGE_SIZE = 100;

  private static final Duration HEARTBEAT_INTERVAL = Duration.ofSeconds(15);

  private final RunProgressRepository repository;

  private final Duration pollInterval;

  private final Duration heartbeatInterval;

  private volatile boolean closing;

  @EventListener(ContextClosedEvent.class)
  void endStreams() {
    closing = true;
  }

  RunProgressStreamService(RunProgressRepository repository) {
    this(repository, Duration.ofMillis(500), HEARTBEAT_INTERVAL);
  }

  RunProgressStreamService(
      RunProgressRepository repository, Duration pollInterval, Duration heartbeatInterval) {
    this.repository = repository;
    this.pollInterval = pollInterval;
    this.heartbeatInterval = heartbeatInterval;
  }

  void write(UUID runId, long afterEventId, @Nullable String resetReason, OutputStream output)
      throws IOException {
    if (resetReason != null || afterEventId != 0) {
      var state = repository.cursorState(runId, afterEventId);
      if (state == null) {
        return;
      }
      String reason = resetReason == null ? cursorResetReason(state, afterEventId) : resetReason;
      if (reason != null) {
        writeReset(output, runId, state, reason);
        return;
      }
    }
    replayAndPoll(runId, afterEventId, output);
  }

  private void replayAndPoll(UUID runId, long afterEventId, OutputStream output)
      throws IOException {
    long cursor = afterEventId;
    long lastWrite = System.nanoTime();
    while (!closing) {
      List<RunProgressEvent> events = repository.findAfter(runId, cursor, PAGE_SIZE);
      if (!events.isEmpty()) {
        for (RunProgressEvent event : events) {
          writeSnapshot(output, event);
        }
        RunProgressEvent last = events.getLast();
        cursor = last.eventId();
        lastWrite = System.nanoTime();
        if (last.terminal()) {
          return;
        }
      }
      if (events.size() == PAGE_SIZE) {
        continue;
      }
      if (runIsTerminal(runId) && repository.findAfter(runId, cursor, 1).isEmpty()) {
        return;
      }
      lastWrite = awaitNextPoll(output, lastWrite);
    }
  }

  private static @Nullable String cursorResetReason(CursorState state, long afterEventId) {
    Long oldest = state.oldestEventId();
    if (oldest == null) {
      return terminal(state.status()) ? "CURSOR_EXPIRED" : "SERVER_RESTARTED";
    }
    if (afterEventId < oldest) {
      return "CURSOR_EXPIRED";
    }
    if (afterEventId > state.lastReservedEventId()) {
      return "SERVER_RESTARTED";
    }
    return state.present() ? null : "CURSOR_MISSING";
  }

  private static void writeReset(OutputStream output, UUID runId, CursorState state, String reason)
      throws IOException {
    // Resuming after a reset must point to retained history, even across legacy gaps.
    long eventId = state.latestEventId();
    String status = state.status();
    ProgressSnapshot payload =
        new ProgressSnapshot("reset", eventId, runId, status, terminal(status), null, reason);
    writeFrame(output, runId, eventId, "reset", payload);
  }

  private boolean runIsTerminal(UUID runId) {
    String status = repository.status(runId);
    return status == null || terminal(status);
  }

  private long awaitNextPoll(OutputStream output, long lastWrite) throws IOException {
    long writeTime = lastWrite;
    if (System.nanoTime() - lastWrite >= heartbeatInterval.toNanos()) {
      output.write(": keep-alive\n\n".getBytes(StandardCharsets.UTF_8));
      output.flush();
      writeTime = System.nanoTime();
    }
    try {
      Thread.sleep(pollInterval.toMillis());
    } catch (InterruptedException exception) {
      Thread.currentThread().interrupt();
      throw new IOException("Progress stream was interrupted", exception);
    }
    return writeTime;
  }

  private static void writeSnapshot(OutputStream output, RunProgressEvent event)
      throws IOException {
    ProgressSnapshot payload =
        new ProgressSnapshot(
            "snapshot",
            event.eventId(),
            event.runId(),
            event.status().databaseValue(),
            event.terminal(),
            new Progress(event.completedUnits(), event.totalUnits(), event.parameters()),
            null);
    writeFrame(output, event.runId(), event.eventId(), "snapshot", payload);
  }

  private static void writeFrame(
      OutputStream output, UUID runId, long eventId, String kind, ProgressSnapshot payload)
      throws IOException {
    String frame =
        "id: "
            + runId
            + ":"
            + eventId
            + "\nevent: "
            + kind
            + "\ndata: "
            + JSON.writeValueAsString(payload)
            + "\n\n";
    output.write(frame.getBytes(StandardCharsets.UTF_8));
    output.flush();
  }

  private static boolean terminal(String status) {
    return Objects.equals(status, RunStatus.COMPLETED.databaseValue())
        || Objects.equals(status, RunStatus.FAILED.databaseValue())
        || Objects.equals(status, RunStatus.CANCELLED.databaseValue());
  }

  private record Progress(long completedUnits, long totalUnits, Snapshot parameters) {}

  private record ProgressSnapshot(
      String kind,
      long eventId,
      UUID runId,
      String status,
      boolean terminal,
      @Nullable Progress progress,
      @Nullable String resetReason) {}
}
