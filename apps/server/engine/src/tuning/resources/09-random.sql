-- Check how often random purchases earn each score.
-- SPDX-FileCopyrightText: 2026 Kilovista contributors
-- SPDX-License-Identifier: Apache-2.0
with histogram as (
    select n as stars, count(name) as starts, count(*) filter (name like 'R%') as ordinary
    from range(4) t(n) left join reachable on plan = player and stars = n group by n
)
select *, min(starts) over () > 0 and max(starts) over () * 2 <= sum(starts) over ()
       and sum(starts) filter (stars = 3) over () * 10 <= sum(starts) over () as random_wins_rare
from histogram order by stars
