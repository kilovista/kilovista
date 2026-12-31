<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC0-1.0
-->

# Riverside economy, version 1

The contributors worked these examples by hand from the rules published by
`WorldCampaign.rules()`. Both `CampaignEconomyTest` and `campaign-economy.test.ts`
read [the same vectors](economy.json). The first four plans cover autumn to
summer. The last one spends the finale grant. Each plan gives the timer
setting and the entire inventory, with the night share fixed at half.

Carry the previous balance forward. Add income, subtract the price of new
items and pay the timer fee on every spread round. The reserve is a scoring
threshold. It does not prevent purchases. The last valid basket costs 360
plus 8 for spreading. The player has 369 credits with no earlier fees and
367 after paying for spread once. The latter plan fails by one credit.

`cash` lists balances after each round. `field` identifies the rejected round.
A saved year cannot drop items, repeat an item, install finale equipment
early, or use spread after buying both coordinators.
