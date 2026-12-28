// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

export function ownsQuery(query: URLSearchParams, keys: readonly string[]): boolean {
  return [...query.keys()].every((key) => keys.includes(key) && query.getAll(key).length === 1);
}
