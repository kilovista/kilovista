// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { act, render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { WebGlContextStatus, webGlAvailable } from './webgl-context';

const renderer = vi.hoisted(() => ({
  gl: { domElement: {} as HTMLCanvasElement },
  invalidate: vi.fn<() => void>(),
}));
vi.mock('@react-three/fiber', () => ({ useThree: () => renderer }));
afterEach(() => vi.restoreAllMocks());

function probe(lost = false) {
  const context = {
    isContextLost: vi.fn<() => boolean>(() => lost),
    getExtension: vi.fn<() => { loseContext: () => void }>(() => ({
      loseContext: vi.fn<() => void>(),
    })),
  };
  const getContext = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue(context as unknown as WebGL2RenderingContext);
  return { context, getContext };
}

test('requires WebGL2 and releases a successful availability probe', () => {
  const { context, getContext } = probe();
  const loseContext = vi.fn<() => void>();
  context.getExtension.mockReturnValue({ loseContext });
  expect(webGlAvailable()).toBe(true);
  expect(getContext).toHaveBeenCalledExactlyOnceWith('webgl2');
  expect(context.getExtension).toHaveBeenCalledExactlyOnceWith('WEBGL_lose_context');
  expect(loseContext).toHaveBeenCalledOnce();
});

test('rejects and releases an already lost probe', () => {
  const { context } = probe(true);
  const loseContext = vi.fn<() => void>();
  context.getExtension.mockReturnValue({ loseContext });
  expect(webGlAvailable()).toBe(false);
  expect(loseContext).toHaveBeenCalledOnce();
});

test('rejects unavailable WebGL2 even when WebGL1 would succeed', () => {
  const getContext = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockImplementation((kind) => (kind === 'webgl' ? ({} as RenderingContext) : null));
  expect(webGlAvailable()).toBe(false);
  expect(getContext).toHaveBeenCalledExactlyOnceWith('webgl2');
});

test('handles denied context creation', () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
    throw new Error('Denied');
  });
  expect(webGlAvailable()).toBe(false);
});

test('handles a missing optional release extension', () => {
  const context = { isContextLost: () => false, getExtension: () => null };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    context as unknown as WebGL2RenderingContext,
  );
  expect(webGlAvailable()).toBe(true);
});

test.each(['lookup', 'release'])('handles an optional extension %s failure', (failure) => {
  const { context } = probe();
  const fail = () => {
    throw new Error('Denied');
  };
  if (failure === 'lookup') {
    context.getExtension.mockImplementation(fail);
  } else {
    context.getExtension.mockReturnValue({ loseContext: fail });
  }
  expect(webGlAvailable()).toBe(true);
});

test('releases the probe when checking context loss throws', () => {
  const { context } = probe();
  context.isContextLost.mockImplementation(() => {
    throw new Error('Denied');
  });
  const loseContext = vi.fn<() => void>();
  context.getExtension.mockReturnValue({ loseContext });
  expect(webGlAvailable()).toBe(false);
  expect(loseContext).toHaveBeenCalledOnce();
});

test('registers one listener pair, restores on demand and disposes on unmount', () => {
  renderer.gl.domElement = document.createElement('canvas');
  renderer.invalidate.mockClear();
  const add = vi.spyOn(renderer.gl.domElement, 'addEventListener');
  const remove = vi.spyOn(renderer.gl.domElement, 'removeEventListener');
  const change = vi.fn<(lost: boolean) => void>();
  const view = render(<WebGlContextStatus onLostChange={change} />);
  view.rerender(<WebGlContextStatus onLostChange={change} />);
  expect(add).toHaveBeenCalledTimes(2);
  for (let cycle = 0; cycle < 2; cycle++) {
    const event = new Event('webglcontextlost', { cancelable: true });
    act(() => {
      renderer.gl.domElement.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(change).toHaveBeenLastCalledWith(true);
    act(() => {
      renderer.gl.domElement.dispatchEvent(new Event('webglcontextrestored'));
    });
    expect(change).toHaveBeenLastCalledWith(false);
  }
  expect(renderer.invalidate).toHaveBeenCalledTimes(2);
  view.unmount();
  expect(remove).toHaveBeenCalledWith('webglcontextlost', add.mock.calls[0]![1]);
  expect(remove).toHaveBeenCalledWith('webglcontextrestored', add.mock.calls[1]![1]);
  renderer.gl.domElement.dispatchEvent(new Event('webglcontextrestored'));
  expect(renderer.invalidate).toHaveBeenCalledTimes(2);
});

test('reports unavailable during server rendering without a document', () => {
  vi.stubGlobal('document', undefined);
  try {
    expect(webGlAvailable()).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});
