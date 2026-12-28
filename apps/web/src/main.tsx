// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { EntryRoutes } from './navigation/EntryRoutes';
import './i18n';
import './ui/Controls.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <EntryRoutes />
  </StrictMode>,
);
