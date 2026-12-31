// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useRef } from 'react';
import { address, readView, type View } from './world-view';
import { flushSync } from 'react-dom';

// Only wait for a live WebGL canvas. The fallback is ready on the first DOM commit.
function ready(signal: AbortSignal) {
  const canvas = document.querySelector<HTMLElement>(
    '.world-canvas[data-covered="true"]:not([data-context-lost="true"])',
  );
  if (!canvas || signal.aborted) {
    return;
  }
  return new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => {
      if (
        !canvas.isConnected ||
        canvas.dataset.covered !== 'true' ||
        canvas.dataset.contextLost === 'true'
      ) {
        done();
      }
    });
    function done() {
      observer.disconnect();
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    }
    const timer = setTimeout(done, 150);
    signal.addEventListener('abort', done, { once: true });
    observer.observe(canvas, {
      attributes: true,
      attributeFilter: ['data-covered', 'data-context-lost'],
    });
  });
}

export function changeLevel(update: () => void) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    update();
    return;
  }
  const controller = new AbortController();
  const transition = document.startViewTransition(async () => {
    if (!controller.signal.aborted) {
      flushSync(update);
      await ready(controller.signal);
    }
  });
  // Skipping a transition rejects ready even when the update itself succeeded.
  void transition.ready.catch(() => undefined);
  return () => {
    controller.abort();
    transition.skipTransition();
  };
}

export function useWorldHistory(view: View, setView: (next: View) => void) {
  const pending = useRef<ReturnType<typeof changeLevel>>(undefined);
  useEffect(() => () => pending.current?.(), []);
  const show = useCallback(
    (next: View) => {
      pending.current?.();
      pending.current = undefined;
      if (view.estate !== next.estate || view.block !== next.block) {
        pending.current = changeLevel(() => setView(next));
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
