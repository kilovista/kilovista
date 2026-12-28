// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useThree } from '@react-three/fiber';
import { useCallback, useEffect, useState } from 'react';

export function webGlAvailable(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    if (!context) {
      return false;
    }
    try {
      return !context.isContextLost();
    } finally {
      // Detection must not retain a GPU context alongside the scene renderer.
      try {
        context.getExtension('WEBGL_lose_context')?.loseContext();
      } catch {
        // Some browsers deny this optional extension despite supporting WebGL2.
      }
    }
  } catch {
    return false;
  }
}

export function WebGlContextStatus({ onLostChange }: { onLostChange: (lost: boolean) => void }) {
  const { gl, invalidate } = useThree();
  useEffect(() => {
    const canvas = gl.domElement;
    const lost = (event: Event) => {
      event.preventDefault();
      onLostChange(true);
    };
    const restored = () => {
      onLostChange(false);
      invalidate();
    };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', restored);
    return () => {
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
    };
  }, [gl, invalidate, onLostChange]);
  return null;
}

export function useSceneStatus() {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  const onFailure = useCallback(() => setFailed(true), []);
  return {
    ready,
    failed,
    contextLost,
    setContextLost,
    onReady,
    onFailure,
  };
}
