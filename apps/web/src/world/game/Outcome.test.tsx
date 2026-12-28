// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { createRef } from 'react';
import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import '../../i18n';
import { GoalRow, Hint, Verdict } from './Outcome';

it('keeps units with numbers in the verdict, value, cause and hint', () => {
  const { container } = render(
    <>
      <Verdict ref={createRef()} won={false} title="Lost" stars={1} total={3} line="Plan: 50 kW." />
      <GoalRow state="no" name="Bill" value="47,38 zł" why="Used 20 kWh." />
      <Hint label="Hint">Warm by 2 °C.</Hint>
    </>,
  );
  expect(container.querySelector('.outcome-verdict')?.textContent).toContain('50\u00a0kW');
  expect(container.querySelector('.outcome-value')?.textContent).toBe('47,38\u00a0zł');
  expect(container.querySelector('.outcome-cause')?.textContent).toBe('Used 20\u00a0kWh.');
  expect(container.querySelector('.outcome-hint')?.textContent).toBe('Hint: Warm by 2\u00a0°C.');
});
