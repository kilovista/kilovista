// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import com.kilovista.result.api.JobProgress;
import com.kilovista.result.api.JobResults.Snapshot;
import com.kilovista.result.internal.ProgressReaders.Group;
import com.kilovista.result.internal.ProgressReaders.Page;
import com.kilovista.result.internal.RunProgressRepository.CursorState;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.context.event.ContextClosedEvent;
import org.springframework.context.event.EventListener;
import tools.jackson.databind.json.JsonMapper;

/** Follows local commits with bounded polling for other servers and missed notifications. */
final class RunProgressStreamService implements JobProgress {
  private static final JsonMapper JSON = JsonMapper.builder().build();

  private static final int PAGE_SIZE = 100;

  private static final Duration HEARTBEAT_INTERVAL = Duration.ofSeconds(15);

  private final RunProgressRepository repository;

  private final Duration pollInterval;

  private final Duration heartbeatInterval;

  private final ProgressReaders readers = new ProgressReaders();

  private volatile boolean closing;

  void committed(UUID id) {
    readers.committed(id);
  }

  @EventListener(ContextClosedEvent.class)
  void endStreams() {
    closing = true;
    readers.wakeAll();
  }

  RunProgressStreamService(RunProgressRepository repository) {
    this(repository, Duration.ofSeconds(5), HEARTBEAT_INTERVAL);
  }

  RunProgressStreamService(
      RunProgressRepository repository, Duration pollInterval, Duration heartbeatInterval) {
    this.repository = repository;
    this.pollInterval = pollInterval;
    this.heartbeatInterval = heartbeatInterval;
  }

  @Override
  public void write(
      UUID runId, long afterEventId, @Nullable String resetReason, OutputStream output)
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
    Group group = readers.subscribe(runId);
    try {
      follow(runId, afterEventId, output, group);
    } finally {
      readers.unsubscribe(runId, group);
    }
  }

  private void follow(UUID runId, long after, OutputStream output, Group group) throws IOException {
    long cursor = after;
    long lastWrite = System.nanoTime();
    while (!closing) {
      // Capture the notification before reading. A commit during SQL or output wakes us too.
      var window = group.current();
      long position = cursor;
      var page = window.read(position, () -> readPage(runId, position));
      for (var event : page.events()) {
        writeSnapshot(output, event);
        cursor = event.eventId();
        lastWrite = System.nanoTime();
      }
      if (page.finished() || closing) {
        return;
      }
      if (page.events().size() < PAGE_SIZE) {
        lastWrite = heartbeat(output, lastWrite);
        group.await(window, pollInterval);
      }
    }
  }

  private Page readPage(UUID id, long cursor) {
    var events = repository.findAfter(id, cursor, PAGE_SIZE);
    if (events.isEmpty()) {
      var status = repository.status(id);
      if (status == null || status.terminal()) {
        // A terminal commit between the page and status reads must be replayed.
        events = repository.findAfter(id, cursor, PAGE_SIZE);
        if (events.isEmpty()) {
          return new Page(events, true);
        }
      }
    }
    return new Page(events, !events.isEmpty() && events.getLast().terminal());
  }

  private static @Nullable String cursorResetReason(CursorState state, long afterEventId) {
    Long oldest = state.oldestEventId();
    if (oldest == null) {
      return state.status().terminal() ? "CURSOR_EXPIRED" : "SERVER_RESTARTED";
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
    var status = state.status();
    ProgressSnapshot payload =
        new ProgressSnapshot(
            "reset", eventId, runId, status.databaseValue(), status.terminal(), null, reason);
    writeFrame(output, runId, eventId, "reset", payload);
  }

  private long heartbeat(OutputStream output, long lastWrite) throws IOException {
    long writeTime = lastWrite;
    if (System.nanoTime() - lastWrite >= heartbeatInterval.toNanos()) {
      output.write(": keep-alive\n\n".getBytes(StandardCharsets.UTF_8));
      output.flush();
      writeTime = System.nanoTime();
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
