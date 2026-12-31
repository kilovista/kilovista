// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

export function writeYears(rows: readonly unknown[]) {
  localStorage.setItem('kilovista.years', JSON.stringify(rows));
}
