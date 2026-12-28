// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

const iconPaths = {
  x: 'M6 6l12 12M6 18L18 6',
  bulb: 'M9 18h6M10 21h4M9 15c0-3-4-3-4-7a7 7 0 0 1 14 0c0 4-4 4-4 7z',
  cross: 'M9 2h6v7h7v6h-7v7H9v-7H2V9h7z',
  phone: 'M3 3h5l2 5-3 2q2 5 7 7l2-3 5 2v5C11 22 2 13 3 3ZM14 3q7 1 7 7m-7-3q3 0 3 3',
  bread: 'M2 16C2 4 22 4 22 16Q22 19 20 19H4Q2 19 2 16ZM7 8l2 4m3-5 2 4m3-3 2 4',
  van:
    'M2 6h12v11H8m-4 0H2m12-8h4l4 5v3h-2m-4 0h-2' +
    'M8 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0m12 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  solar: 'M2 17 5 4h14l3 13zM4 10h16M10 4 9 17m5-13 1 13m-3 0v4m-5 0h10',
  east: 'M3 12h18m-8-8 8 8-8 8',
  south: 'M12 3v18m-8-8 8 8 8-8',
  split: 'M1 12h22m-6-6 6 6-6 6M7 6l-6 6 6 6',
  thermometer: 'M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0M12 8v10m5-12h3m-3 4h2',
  bolt: 'M14 1 4 14h7l-1 9 10-13h-7z',
  equal: 'M3 8h18M3 16h18',
  timer: 'M9 2h6m-3 0v3m6 2 3-3M12 14l4-5M12 5a8.5 8.5 0 1 0 .01 0',
  pin: 'M12 22S4 14 4 9a8 8 0 0 1 16 0c0 5-8 13-8 13M12 6a3 3 0 1 0 .01 0',
  back: 'M21 12H3m8-8-8 8 8 8',
  skip: 'M2 4l10 8L2 20zm10 0 10 8-10 8z',
  sliders: 'M2 6h20M2 12h20M2 18h20M6 4v4m10 2v4m-6 2v4',
  star: 'm12 2 3.2 6.5 7.2 1-5.2 5.1 1.2 7.1-6.4-3.4-6.4 3.4 1.2-7.1-5.2-5.1 7.2-1z',
  leaf: 'M3 22Q5 14 16 9M6 17C0 5 15 8 21 2Q23 24 6 17Z',
  spring:
    'M12 22V10Q3 14 4 3l5 3 3-5 3 5 5-3q1 11-8 7M12 22Q4 22 2 15q8 0 10 7Q20 22 22 15Q14 15 12 22',
  summer:
    'M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12M1 12h2m18 0h2M12 1v2m0 18v2M4 4l2 2m12 12 2 2' +
    'M4 20l2-2M18 6l2-2',
  snow: 'M12 1v22M3 7l18 10M3 17 21 7M9 3l3 3 3-3M9 21l3-3 3 3',
  heat: 'M2 21h20M6 17C0 11 10 9 6 3M12 17C6 11 16 9 12 3M18 17C12 11 22 9 18 3',
  plug: 'M8 2v6m8-6v6M4 8h16v4q0 6-8 6t-8-6zM12 18v5',
  transformer: 'M2 10h20M3 10v12h18V10M6 10V2m6 8V2m6 8V2M4 5h16M13 13l-3 3h4l-3 3',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 15v2',
  wrench: 'M14 4a6 6 0 0 0-5 8l-7 7 3 3 7-7a6 6 0 0 0 8-7l-4 4-4-4 4-4z',
  moon: 'M13 2A10 10 0 1 0 22 15 10 10 0 0 1 13 2Z',
  coins: 'M7 6a7 3 0 1 0 14 0 7 3 0 1 0-14 0v9c0 4 14 4 14 0V6M7 11c0 4 14 4 14 0M3 12v6q0 4 12 3',
  gear:
    'M10 2h4l.5 2.5 2 1 2.5-1 2 3-1.6 2 .6 2 2 .5v3l-2.5.5-1 2 1 2-3 2-2-1.5-2 .5' +
    '-.5 2h-3l-.5-2-2-1-2 1-2-3 1.5-2-1-2L1 13v-3l2.5-.5 1-2-1-2 3-2 2 1 1.5-.5z' +
    'M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
  home: 'M3 10 12 2l9 8M5 9v13h5v-8h4v8h5V9M8 6V3h3',
  battery: 'M9 3V1h6v2M5 3h14v20H5zM8 13h8m-4-4v8',
  grid: 'm12 2-7 7h14zM8 9 4 22m12-13 4 13M6 16h12M7 12h10M3 22h18M12 2v20',
  load: 'M4 22v-6h3v6zM10 22V9h3v13zM16 22V3h3v19z',
  document: 'M6 2h9l5 5v15H6zM15 2v6h5M9 12h8m-8 4h8',
  play: 'm8 4 12 8-12 8z',
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10M12 3V1m0 22v-2M3 12H1m22 0h-2M4 4 2 2m18 18 2 2',
  clock: 'M12 7v5l4 3M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20',
  ring: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14',
  check: 'm5 12 4 4L19 6',
  cost: 'M3 8c0-4 12-4 12 0s-12 4-12 0m0 0v9c0 4 12 4 12 0V8M3 12c0 4 12 4 12 0M17 9h4v12h-4',
  car: 'm5 7 2-5h10l2 5M3 7h18v11H3zM5 18v3m14-3v3M6 12h2m8 0h2M3 7l-2-1m20 1 2-1',
  target: 'M20 12a8 8 0 1 1-8-8M16 12a4 4 0 1 1-4-4M12 12l9-9m-5 0h5v5',
  info: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M12 11v6m0-11v1',
  refresh: 'M20 8a9 9 0 0 0-16-1M4 4v3h4M4 16a9 9 0 0 0 16 1m0 3v-3h-4',
  warning: 'm12 2 11 20H1zM12 9v6m0 3v1',
  pause: 'M7 4h3v16H7zM14 4h3v16h-3z',
  cube: 'm12 2 10 5v10l-10 5-10-5V7zM2 7l10 5 10-5M12 12v10M7 4.5l10 5',
  chevronRight: 'm9 5 7 7-7 7',
} as const;

export type UiIconName = keyof typeof iconPaths;

export function UiIcon({ name, className = '' }: { name: UiIconName; className?: string }) {
  return (
    <svg
      className={`ui-icon ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={iconPaths[name]} />
    </svg>
  );
}
