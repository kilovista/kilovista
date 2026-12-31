// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useLayoutEffect, useState } from 'react';
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Only pass temporary parts. The merged geometry owns its own attributes.
export function mergeAndDispose(parts: BufferGeometry[]) {
  try {
    const merged = mergeGeometries(parts);
    if (!merged) {
      throw new Error('Incompatible geometry attributes');
    }
    return merged;
  } finally {
    for (const part of parts) {
      part.dispose();
    }
  }
}

// Fiber owns declarative children. Geometries passed by reference belong to their users.
const users = new WeakMap<BufferGeometry, number>();
export function useGeometry(geometry: BufferGeometry) {
  useLayoutEffect(() => {
    users.set(geometry, (users.get(geometry) ?? 0) + 1);
    return () => {
      // Allow Strict Mode to attach the same resource again before releasing it.
      queueMicrotask(() => {
        const remaining = (users.get(geometry) ?? 1) - 1;
        if (remaining > 0) {
          users.set(geometry, remaining);
        } else {
          users.delete(geometry);
          geometry.dispose();
        }
      });
    };
  }, [geometry]);
}

function capacity(count: number) {
  return count ? Math.max(8, 2 ** Math.ceil(Math.log2(count))) : 0;
}

// A growing batch can outgrow its buffer. A smaller draw only changes mesh.count.
export function useInstanceCapacity(count: number) {
  const [reserved, reserve] = useState(() => capacity(count));
  if (count > reserved) {
    const next = capacity(count);
    reserve(next);
    return next;
  }
  return reserved;
}
