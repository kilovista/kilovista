// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import java.io.IOException;
import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;

/** A run has one shared page until a commit or a fallback read. PostgreSQL owns the history. */
final class ProgressReaders {
  private final Map<UUID, Group> active = new HashMap<>();

  record Page(List<RunProgressEvent> events, boolean finished) {
    Page {
      events = List.copyOf(events);
    }
  }

  static final class Window {
    private final CountDownLatch changed = new CountDownLatch(1);
    private long position;
    private @Nullable Page page;

    // This lock is independent of notifications, registration and other runs.
    synchronized Page read(long cursor, Supplier<Page> load) {
      if (page == null || position != cursor) {
        page = load.get();
        position = cursor;
      }
      return page;
    }

    private boolean await(Duration interval) throws IOException {
      try {
        return changed.await(interval.toNanos(), TimeUnit.NANOSECONDS);
      } catch (InterruptedException interrupted) {
        Thread.currentThread().interrupt();
        throw new IOException("Progress stream was interrupted", interrupted);
      }
    }
  }

  static final class Group {
    private int readers;
    private final AtomicReference<Window> latest = new AtomicReference<>(new Window());

    Window current() {
      return latest.get();
    }

    private void refresh(Window previous) {
      if (latest.compareAndSet(previous, new Window())) {
        previous.changed.countDown();
      }
    }

    void await(Window previous, Duration interval) throws IOException {
      if (!previous.await(interval)) {
        refresh(previous);
      }
    }
  }

  synchronized Group subscribe(UUID id) {
    Group group = active.computeIfAbsent(id, ignored -> new Group());
    group.readers++;
    return group;
  }

  synchronized void unsubscribe(UUID id, Group group) {
    group.readers--;
    if (group.readers == 0) {
      active.remove(id, group);
    }
  }

  synchronized void committed(UUID id) {
    Group group = active.get(id);
    if (group != null) {
      group.refresh(group.current());
    }
  }

  synchronized void wakeAll() {
    active.values().forEach(group -> group.refresh(group.current()));
  }
}
