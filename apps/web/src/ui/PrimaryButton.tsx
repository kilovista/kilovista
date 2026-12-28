// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { ReactNode } from 'react';
import { UiIcon, type UiIconName } from './UiIcon';

type Props = { children: ReactNode; icon: UiIconName; onClick: () => void; disabled?: boolean };
export function PrimaryButton({ children, icon, onClick, disabled }: Props) {
  return (
    <button type="button" className="game-entry" onClick={onClick} disabled={disabled}>
      <span>
        <UiIcon name={icon} className={icon === 'play' || icon === 'skip' ? 'solid' : ''} />
        {children}
      </span>
    </button>
  );
}
