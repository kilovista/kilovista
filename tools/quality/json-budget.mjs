// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

export function countLines(source) {
  let lines = 0;
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === '\n') {
      lines += 1;
    }
  }
  return lines + Number(source.length > 0 && !source.endsWith('\n'));
}

function sumLines(fileLines) {
  let total = 0;
  for (const lines of fileLines.values()) {
    total += lines;
  }
  return total;
}

function fileBudgetErrors(file, lines, budget) {
  const entry = budget.allowlist[file];
  const limit = entry ? entry.lines : budget.perFileLines;
  if (lines <= limit) {
    return [];
  }
  const limitName = entry ? 'allowlisted limit' : 'per-file limit';
  return [
    `${JSON.stringify(file)} has ${lines} lines, above the ${limit}-line ${limitName}. ` +
      'Shrink it or generate it under build/ from a recipe with a checksum.',
  ];
}

function allowlistReasonErrors(allowlist) {
  return Object.entries(allowlist).flatMap(([file, { reason }]) => {
    if (typeof reason === 'string' && reason.trim() !== '') {
      return [];
    }
    return [`${JSON.stringify(file)}: Record an allowlist reason in the JSON budget.`];
  });
}

export function checkJsonBudget(fileLines, budget) {
  const totalLines = sumLines(fileLines);
  const errors = [];
  if (totalLines > budget.totalLines) {
    errors.push(
      `JSON total is ${totalLines} lines, above the ${budget.totalLines}-line budget. ` +
        'Shrink JSON files or generate them under build/ from recipes with checksums.',
    );
  }
  return {
    totalLines,
    errors: errors.concat(
      [...fileLines].flatMap(([file, lines]) => fileBudgetErrors(file, lines, budget)),
      allowlistReasonErrors(budget.allowlist),
    ),
  };
}

export function ratchetJsonBudget(fileLines, budget) {
  const allowlist = {};
  for (const [file, entry] of Object.entries(budget.allowlist)) {
    const lines = fileLines.get(file);
    if (lines !== undefined && lines > budget.perFileLines) {
      allowlist[file] = { ...entry, lines: Math.min(entry.lines, lines) };
    }
  }
  return {
    allowlist,
    perFileLines: budget.perFileLines,
    totalLines: Math.min(budget.totalLines, sumLines(fileLines)),
  };
}

export function formatJsonBudget({ allowlist, perFileLines, totalLines }) {
  const entries = Object.keys(allowlist)
    .sort()
    .map((file) => {
      const { lines, reason } = allowlist[file];
      const formattedReason = reason === undefined ? '' : `, "reason": ${JSON.stringify(reason)}`;
      return `    ${JSON.stringify(file)}: { "lines": ${lines}${formattedReason} }`;
    });
  const formattedAllowlist = entries.length === 0 ? '{}' : `{\n${entries.join(',\n')}\n  }`;
  return (
    `{\n  "allowlist": ${formattedAllowlist},\n` +
    `  "perFileLines": ${perFileLines},\n  "totalLines": ${totalLines}\n}\n`
  );
}
