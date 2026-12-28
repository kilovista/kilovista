// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect } from 'react';
import { address, readView, type View } from './world-view';
import { flushSync } from 'react-dom';

// Keep the outgoing frame until the replacement canvas is ready or its context fails.
function changeLevel(update: () => void) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    update();
    return;
  }
  document.startViewTransition(async () => {
    flushSync(update);
    const deadline = performance.now() + 1200;
    while (
      document.querySelector('.world-canvas[data-covered="true"]') &&
      performance.now() < deadline
    ) {
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
  });
}

export function useWorldHistory(view: View, setView: (next: View) => void) {
  const show = useCallback(
    (next: View) => {
      if (view.estate !== next.estate || view.block !== next.block) {
        changeLevel(() => setView(next));
      } else {
        setView(next);
      }
    },
    [setView, view],
  );

  const change = useCallback(
    (patch: Partial<View>) => {
      const next = { ...view, ...patch };
      if (next.caseId || view.caseId) {
        changeCase(view, next);
      } else if (
        view.estate !== next.estate ||
        view.block !== next.block ||
        view.house !== next.house
      ) {
        history.pushState(null, '', address(next));
      } else {
        history.replaceState(history.state, '', address(next));
      }
      show(next);
    },
    [show, view],
  );

  useEffect(() => {
    const restore = () => show(readView());
    function navigate(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        !(event.target instanceof Element)
      ) {
        return;
      }
      const link = event.target.closest<HTMLAnchorElement>(
        '.world-page .kv-breadcrumb a, .world-page .kv-back-link',
      );
      if (!link) {
        return;
      }
      event.preventDefault();
      history.pushState(null, '', link.href);
      restore();
    }
    window.addEventListener('popstate', restore);
    document.addEventListener('click', navigate);
    return () => {
      window.removeEventListener('popstate', restore);
      document.removeEventListener('click', navigate);
    };
  }, [show]);
  return change;
}

function changeCase(view: View, next: View) {
  if (!view.caseId) {
    history.pushState({ fromRiverside: true }, '', address(next));
  } else if (next.caseId) {
    history.replaceState(history.state, '', address(next));
  } else if (location.search) {
    history.replaceState(null, '', location.pathname);
  }
}
