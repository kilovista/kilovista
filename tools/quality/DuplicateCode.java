// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import net.sourceforge.pmd.cpd.CPDConfiguration;
import net.sourceforge.pmd.cpd.CpdAnalysis;
import net.sourceforge.pmd.cpd.Match;

class DuplicateCode {
  public static void main(String[] directories) throws IOException {
    if (duplicates("tools/quality/ForbiddenDuplicateFixture.java").isEmpty()) {
      throw new AssertionError("CPD missed the duplicated fixture");
    }
    var matches = duplicates(directories);
    if (!matches.isEmpty()) {
      for (var match : matches) {
        System.err.println(match.getTokenCount() + " duplicated tokens");
        for (var mark : match) {
          System.err.println(mark.getLocation().startPosToStringWithFile());
        }
      }
      throw new AssertionError("Duplicated production code");
    }
  }

  private static List<Match> duplicates(String... paths) throws IOException {
    var matches = new ArrayList<Match>();
    var config = new CPDConfiguration();
    config.setMinimumTileSize(100);
    try (var analysis = CpdAnalysis.create(config)) {
      for (String path : paths) {
        analysis.files().addFileOrDirectory(Path.of(path), true);
      }
      analysis.performAnalysis(
          report -> {
            if (!report.getProcessingErrors().isEmpty()
                || report.getNumberOfTokensPerFile().isEmpty()) {
              throw new IllegalStateException("CPD input error " + report.getProcessingErrors());
            }
            matches.addAll(report.getMatches());
          });
    }
    return matches;
  }
}
