// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.tngtech.archunit.core.importer.ImportOption;
import io.kilovista.worker.RivalWorker;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.modulith.core.ApplicationModules;
import org.springframework.modulith.core.Violations;

@SuppressWarnings("PMD.UnitTestContainsTooManyAsserts")
class ModularityTest {
  @Test
  void tablesStayInTheirOwningModule() throws IOException {
    var root = Path.of("src/main/java/com/kilovista");
    for (var module : Set.of("result", "rival")) {
      var foreign =
          "result".equals(module)
              ? "rival_run|rival_work|rival_result|rival_slot|event_publication"
              : "run_record|run_progress_event|"
                  + "(?:into|update|delete\\s+from|truncate(?:\\s+table)?)\\s+run_state";
      var tables = Pattern.compile("(?i)\\b(" + foreign + ")\\b");
      try (var files = Files.walk(root.resolve(module))) {
        for (var file : files.filter(path -> path.toString().endsWith(".java")).toList()) {
          assertFalse(tables.matcher(Files.readString(file)).find(), file.toString());
        }
      }
    }
  }

  @Test
  void verifiesApplicationModules() {
    ApplicationModules modules = ApplicationModules.of(KilovistaApplication.class);
    assertEquals(
        Set.of("result", "engine", "rival", "simulation"),
        modules.stream()
            .map(module -> module.getIdentifier().toString())
            .collect(Collectors.toSet()),
        "Application ownership must match the declared module set");
    modules.verify();
    assertTrue(
        modules.getModuleByType(RivalWorker.class).isEmpty(),
        "The worker runs outside the server module graph");
  }

  @Test
  void rejectsRivalAccessToResultInternals() {
    ImportOption includeFixtureClasses = location -> true;
    ApplicationModules fixture =
        ApplicationModules.of("com.example.modulefixture", includeFixtureClasses);

    Violations violations = assertThrows(Violations.class, fixture::verify);

    assertTrue(
        violations.getMessage().contains("InternalResult"),
        "The forbidden rival dependency must cause the module violation");
  }
}
