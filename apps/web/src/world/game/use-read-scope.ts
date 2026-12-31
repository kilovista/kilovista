// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef } from 'react';

// An action can span multiple requests. Navigating away retires all of them.
export function useReadScope() {
  const active = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    const cancel = () => active.current?.abort();
    window.addEventListener('popstate', cancel);
    return () => {
      cancel();
      window.removeEventListener('popstate', cancel);
    };
  }, []);
  return () => {
    active.current?.abort();
    active.current = new AbortController();
    return active.current.signal;
  };
}
