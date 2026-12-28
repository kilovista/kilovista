-- Must means present in >90% of wins. Dud means <10% of eligible pairs gain at least 5 days.
-- Both plans must be affordable and the base must hold at least 500 days.
-- SPDX-FileCopyrightText: 2026 Kilovista contributors
-- SPDX-License-Identifier: Apache-2.0
with gains as (
    select item, b.safe - a.safe as gain
    from items cross join scores a join scores b
      on b.mask = (a.mask | bit) and b.all_night = a.all_night and b.spread = a.spread
    where (a.mask & bit) = 0 and a.affordable and b.affordable and a.safe >= 500
), shares as (
    select item, avg(((mask & bit) <> 0)::int) as overall,
           avg(((mask & bit) <> 0)::int) filter (stars = 3) as winners
    from items cross join scores group by item
)
select item, count(gain) as pairs, median(gain) as median_days,
       round(quantile_cont(gain, .9), 1) as p90, round(100 * avg((gain >= 5)::int), 2) as gain_5_pct,
       round(100 * overall, 2) as all_pct, round(100 * winners, 2) as three_star_pct,
       concat_ws(' ', if(winners > .9, 'must', null), if(avg((gain >= 5)::int) < .1, 'dud', null)) as flags
from shares left join gains using(item) group by item, overall, winners order by item
