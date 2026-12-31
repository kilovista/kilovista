// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.kilovista.result.api.JobResults;
import com.kilovista.result.api.RunStatus;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

public final class ContractProgress {
  static final JobResults.Snapshot PARAMETERS = new JobResults.Snapshot(1, 8, 0, 950, 1000);

  private ContractProgress() {}

  public static JobResults completed(UUID id) {
    var repository = mock(RunProgressRepository.class);
    when(repository.status(id)).thenReturn("completed");
    when(repository.cursorState(id, 0))
        .thenReturn(new RunProgressRepository.CursorState("completed", 1, 1L, 1, false));
    var event = new RunProgressEvent(id, 1, RunStatus.COMPLETED, 1, 1, PARAMETERS);
    when(repository.findAfter(id, 0, 100)).thenReturn(List.of(event));
    return new StoredJobResults(
        mock(JdbcTemplate.class), repository, new RunProgressStreamService(repository));
  }
}
