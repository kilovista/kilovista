// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

export function suppressesComplexity(source) {
  const java = source.replaceAll(/\\u+([\da-f]{4})/gi, (_, hex) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
  const warnings = /@(?:[\w.]+)?SuppressWarnings\s*\(([^)]*)\)/g;
  const blocked = /"(?:PMD(?:\.(?:Cyclomatic|Cognitive|NPath)Complexity|\.\*)?|all)"/;
  return (
    /\/\/[^\n]*\bNOPMD\b/.test(java) ||
    [...java.matchAll(warnings)].some(([, value]) =>
      blocked.test(value.replaceAll(/"\s*\+\s*"/g, '')),
    )
  );
}
