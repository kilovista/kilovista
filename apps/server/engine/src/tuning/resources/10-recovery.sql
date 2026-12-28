-- Check if a single cause explains at least half the days recovered by better play.
-- SPDX-FileCopyrightText: 2026 Kilovista contributors
-- SPDX-License-Identifier: Apache-2.0
with saved as (
    select name, a.cause, count(*) as days_saved
    from starts join results a on a.plan = player join results b on b.plan = best and a.day = b.day
    where name like 'R%' and a.cause <> 0 and b.cause = 0 group by name, a.cause
), reasons as (
    select name, 2 * max(days_saved) >= sum(days_saved) as clear from saved group by name
)
select count(*) as improved, countif(b.stars > a.stars) as gained_stars,
       countif(clear) as explained,
       improved >= 140 and explained * 5 >= improved * 4 as recovery_explained
from reasons join starts using(name) join scores a on a.plan = player join scores b on b.plan = best
where b.safe > a.safe
