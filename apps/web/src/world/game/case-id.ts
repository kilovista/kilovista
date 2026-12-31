// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

// Routes need the case names before any scenery or simulation data has loaded.
export const caseId = {
  cars: 'eight-cars',
  frost: 'before-the-frost',
  roof: 'east-west-roof',
  bakery: 'dearest-quarter-hour',
  nurse: 'nurse-on-call',
} as const;
