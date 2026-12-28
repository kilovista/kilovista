// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { RivalRequest } from '../../api/client';
import { order, rivalPlan } from './finale-state';

const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
// CRC-8 over the nine payload bytes, most significant bit first.
function checksum(value: bigint) {
  let crc = 0;
  for (let bit = 71n; bit >= 0; bit--) {
    const feedback = (crc >> 7) ^ Number((value >> bit) & 1n);
    crc = ((crc << 1) & 255) ^ (feedback ? 7 : 0);
  }
  return BigInt(crc);
}
export function encode(y: RivalRequest & { version: string }) {
  const plans = [...y.seasons, y.finale];
  let first = 0;
  for (const item of order.slice(0, 9)) {
    first = 6 * first + 1 + plans.findIndex((p) => p.items.includes(item));
  }
  let value = (BigInt(y.version) << 55n) | (BigInt(y.seed) << 24n) | BigInt(first);
  for (const k of order.slice(9)) {
    value = value * 2n + BigInt(y.finale.items.includes(k));
  }
  for (const p of plans) {
    const spread = p.timers === 'spread' && !(p.items.includes('CA') && p.items.includes('CB'));
    value = value * 4n + BigInt(p.night === 'full') + 2n * BigInt(spread);
  }
  value = value * 256n + checksum(value);
  return Array.from({ length: 16 }, (_, i) => alphabet[Number((value >> BigInt(75 - i * 5)) & 31n)])
    .join('')
    .match(/.{4}/g)!
    .join('-');
}
function payload(code: string) {
  const input = code.toUpperCase().replace(/[\s-]/g, '').replaceAll('O', '0').replace(/[IL]/g, '1');
  if (!/^.{16}$/.test(input)) {
    return;
  }
  let value = 0n;
  for (const c of input) {
    const index = alphabet.indexOf(c);
    if (index < 0) {
      return;
    }
    value = value * 32n + BigInt(index);
  }
  return value;
}
export function decode(code: string) {
  const bits80 = payload(code);
  if (bits80 === undefined) {
    return;
  }
  let value = bits80;
  function take(bits: number) {
    const result = Number(value % (1n << BigInt(bits)));
    value >>= BigInt(bits);
    return result;
  }
  if (BigInt(take(8)) !== checksum(value)) {
    return;
  }
  const plans = Array.from({ length: 5 }, () => {
    const v = take(2);
    return rivalPlan([], !!(v & 1), !!(v & 2));
  }).reverse();
  const finale = plans[4]!;
  const extra = take(3);
  let first = take(24);
  const seed = take(31),
    version = String(value);
  if (!seed || first >= 6 ** 9) {
    return;
  }
  for (const item of order.slice(0, 9).reverse()) {
    const start = first % 6;
    if (start) {
      for (const p of plans.slice(start - 1)) {
        p.items.unshift(item);
      }
    }
    first = Math.floor(first / 6);
  }
  finale.items.push(...order.slice(9).filter((_, i) => extra & (4 >> i)));
  for (const p of plans) {
    if (p.items.includes('CA') && p.items.includes('CB')) {
      p.timers = 'sync';
    }
  }
  return { version, seed, seasons: plans.slice(0, 4), finale };
}
