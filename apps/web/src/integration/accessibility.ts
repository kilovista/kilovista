// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import axe from 'axe-core';
import type { Page } from 'playwright-core';
import { expect } from 'vitest';

export async function assertAccessible(page: Page) {
  // Run the audit via Playwright. The deployed CSP blocks inline script tags.
  await page.evaluate(axe.source);
  const violations = await page.evaluate(async () => {
    const result = await (window as Window & typeof globalThis & { axe: typeof axe }).axe.run();
    return result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]);
  });
  expect(violations).toEqual([]);
}
