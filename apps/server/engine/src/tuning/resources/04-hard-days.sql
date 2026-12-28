-- Inspect days beating >90% of affordable plans. Freezing at 18:00, dim below 50% sunshine.
-- SPDX-FileCopyrightText: 2026 Kilovista contributors
-- SPDX-License-Identifier: Apache-2.0
with difficulty as (
    select day, avg((cause <> 0)::int) as failure
    from results join plans using(plan) where affordable group by day
)
select season, if(evening_c < 0, 'freezing', 'above or at zero') as temperature,
       if(sunshine < .5, 'dim', 'bright') as sky,
       countif(failure > .9) as hard_days, count(*) as days
from difficulty join days using(day) group by all order by 1, 2, 3
