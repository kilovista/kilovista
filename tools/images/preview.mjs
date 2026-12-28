// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

export async function preview(page) {
  await page.addStyleTag({ content: styles });
  await page.evaluate(() => {
    const poster = document.createElement('div');
    poster.className = 'poster';
    const title = document.querySelector('.kv-brand').cloneNode(true);
    const caption = document.createElement('p');
    caption.textContent = 'Keep the lights on';
    poster.append(title, caption);
    document.querySelector('.kv-shell').append(poster);
  });
  await page.waitForFunction(
    () => document.querySelector('.world-viewport canvas')?.clientHeight === 640,
  );
  await page.evaluate(
    () =>
      new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
}

const styles = `body * {
  visibility: hidden !important;
}
.world-viewport {
  grid-area: auto !important;
  position: fixed !important;
  inset: 0 !important;
  width: 100vw !important;
  height: 100vh !important;
  transform: translateX(218px);
}
.world-viewport .world-canvas canvas,
.poster,
.poster * {
  visibility: visible !important;
}
.poster {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  padding-left: 78px;
  background: linear-gradient(
    90deg,
    var(--kv-background) 30%,
    transparent 40%
  );
  color: var(--kv-ink);
  font: 500 44px/1.2 var(--kv-font);
}
.poster .kv-brand {
  font-size: 96px !important;
  height: auto !important;
}
.poster p {
  margin: 12px 0 0;
  white-space: nowrap;
}
`;
