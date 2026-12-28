// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

export const routes = [
  { name: 'Start', query: '', start: true },
  { name: 'District', query: '?world=district', start: true },
  { name: 'Estate A', query: '?world=estate', start: false },
  { name: 'Estate B', query: '?world=estate&estate=B', start: false },
  { name: 'House', query: '?world=estate&house=1', start: false },
  { name: 'Block C', query: '?world=district&level=block', start: false },
] as const;
