-- Check that winning from the sampled starts requires no common purchase.
-- SPDX-FileCopyrightText: 2026 Kilovista contributors
-- SPDX-License-Identifier: Apache-2.0
with wins as (select distinct mask from reachable where stars = 3)
select count(*) as minimal_sets, countif((mask & 512) = 0) as without_station,
       countif((mask & 3072) = 0) as without_insulation, bit_and(mask) as shared_mask,
       minimal_sets >= 4 and shared_mask = 0 and without_station > 0
       and without_insulation > 0 as no_required_item
from minimal('wins')
