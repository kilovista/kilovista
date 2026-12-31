// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.api;

import java.io.IOException;
import java.io.OutputStream;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** Replays committed progress from the requested position and follows the job to completion. */
@FunctionalInterface
public interface JobProgress {
  void write(UUID id, long after, @Nullable String resetReason, OutputStream output)
      throws IOException;
}
