// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useGame } from './use-game';
import { act, renderHook, waitFor, fireEvent, render, screen } from '@testing-library/react';
import { it, expect, vi, afterEach } from 'vitest';
import { i18n } from '../../i18n';
import { data, outcomes } from './tutorial.test-support';
import { CaseHeader } from './CaseHeader';
import { TutorialPanel } from './Tutorial';
import { useTutorial } from './use-tutorial';
import en from '../../i18n/locales/en/world.json';
import pl from '../../i18n/locales/pl/world.json';

function Visit() {
  const { lesson, open, close, nightAction } = useTutorial();
  return lesson ? (
    <>
      <CaseHeader leave={close} />
      <TutorialPanel
        leave={close}
        lesson={lesson}
        homes={140}
        autumn={close}
        send={nightAction}
        retry={open}
      />
    </>
  ) : (
    <button type="button" onClick={open}>
      Open tutorial
    </button>
  );
}
afterEach(async () => {
  vi.unstubAllGlobals();
  localStorage.clear();
  await i18n.changeLanguage('en');
});
it('restores a tutorial choice after Back and Forward without loading again', async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json(data));
  vi.stubGlobal('fetch', request);
  const { result } = renderHook(() => useGame(undefined));
  act(() => result.current.tutorial());
  await waitFor(() => expect(result.current.lesson?.phase).toBe('plan'));
  act(() => result.current.nightAction({ index: 4 }));
  const saved = result.current.lesson;
  await act(async () => history.back());
  await waitFor(() => expect(result.current.lesson).toBeUndefined());
  await act(async () => history.forward());
  await waitFor(() => expect(result.current.lesson).toBe(saved));
  expect(request).toHaveBeenCalledOnce();
});

function checkGoals(index: number, locale: string) {
  const choice = data.choices[index]!;
  const count = [choice.carStar, choice.billStar, choice.limitStar].filter((star) => !star).length;
  expect(document.querySelectorAll('.outcome-row[data-state=no]')).toHaveLength(count);
  expect(document.querySelectorAll('.outcome-cause')).toHaveLength(Math.min(1, count));
  const bill = document.querySelectorAll('.outcome-value')[2]!;
  const target = choice.carStar ? /cheapest|najtaniej/ : /car not full|auto niepełne/;
  expect(target.test(bill.textContent)).toBe(!choice.billStar);
  const cheapest = locale === 'en' ? 'cheapest zł 40.00' : 'najtaniej 40,00';
  expect(bill.textContent.replaceAll('\u00a0', ' ').includes(cheapest)).toBe(
    choice.carStar && !choice.billStar,
  );
}
function setup() {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const request = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(data));
  vi.stubGlobal('fetch', request);
  render(<Visit />);
  return request;
}
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
it.each([
  ['en', en],
  ['pl', pl],
] as const)('explains every hour in %s with reduced motion', async (locale, copy) => {
  await i18n.changeLanguage(locale);
  const request = setup();
  const { lesson } = copy;
  click('Open tutorial');
  await screen.findByRole('slider');
  expect(document.querySelector('.night-readings')).toHaveTextContent(lesson.rate.expensive);
  for (const [index, why] of outcomes.entries()) {
    const slider = screen.getByRole('slider');
    fireEvent.change(slider, { target: { value: index.toString() } });
    const selected = slider.getAttribute('aria-valuetext');
    click(lesson.action.play);
    const outcome = i18n.getResourceBundle(locale, 'world').outcome;
    expect(document.querySelector('.outcome')).toHaveTextContent(lesson[why]);
    const passed = why === 'held';
    checkGoals(index, locale);
    expect(document.activeElement).toHaveAccessibleName(
      new RegExp(passed ? outcome.won : outcome.lost),
    );
    const tip = document.querySelector('.outcome-hint')?.textContent;
    const bill = document.querySelectorAll('.outcome-value')[2]!.textContent;
    expect(screen.getByRole('heading', { level: 2 })).toHaveFocus();
    expect(document.querySelector('.game-entry')).toHaveTextContent(
      why === 'held' ? lesson.exit.autumn : outcome.hour,
    );
    expect(screen.queryByText(lesson.bridge.replace('{{n}}', '140')) !== null).toBe(why === 'held');
    click(passed ? outcome.again : outcome.hour);
    expect(document.activeElement).toHaveAccessibleDescription(tip ?? '');
    expect(screen.getByRole('slider')).toHaveValue(String(index));
    expect(document.querySelector('.night-readings')).toHaveTextContent(selected!);
    expect(
      document.querySelector('.night-readings span')!.textContent.replaceAll('\u00a0', ' '),
    ).toBe(bill.replaceAll('\u00a0', ' '));
  }
  expect(request).toHaveBeenCalledTimes(1);
});
it.each([
  undefined,
  {
    getItem() {
      throw new Error();
    },
    setItem() {
      throw new Error();
    },
  },
])('retries and leaves without storage %o', async (storage) => {
  vi.stubGlobal('localStorage', storage);
  const request = setup().mockRejectedValueOnce(new Error());
  click('Open tutorial');
  fireEvent.click(await screen.findByText(en.game.retry));
  await screen.findByRole('slider');
  fireEvent.click(screen.getByRole('link', { name: /Kilovista/ }));
  expect(screen.getByText('Open tutorial')).toBeInTheDocument();
  request.mockRejectedValueOnce(new Error());
  click('Open tutorial');
  await screen.findByText(en.game.retry);
  click(en.riverside);
  expect(screen.getByText('Open tutorial')).toBeInTheDocument();
});

it('routes the two quiet loss actions to the year and Riverside separately', async () => {
  await i18n.changeLanguage('en');
  const leave = vi.fn<() => void>();
  const autumn = vi.fn<() => void>();
  render(
    <TutorialPanel
      lesson={{ data, phase: 'result', index: 0, last: data.choices[0]!, step: data.departureStep }}
      homes={140}
      leave={leave}
      autumn={autumn}
      send={vi.fn<() => void>()}
      retry={vi.fn<() => void>()}
    />,
  );
  click('Skip and play the year');
  expect(autumn).toHaveBeenCalledOnce();
  expect(leave).not.toHaveBeenCalled();
  click(en.cases.back);
  expect(leave).toHaveBeenCalledOnce();
  expect(autumn).toHaveBeenCalledOnce();
});
