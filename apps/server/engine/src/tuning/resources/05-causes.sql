-- Target recurring overloads that persist even above 850 safe days.
-- SPDX-FileCopyrightText: 2026 Kilovista contributors
-- SPDX-License-Identifier: Apache-2.0
select season, case when cause = 17 then 'Departure'
       else ['A','B','Block','Substation'][1 + (cause - 1) // 4] || ' ' ||
            ['solar export','night peak','evening peak','day peak'][1 + (cause - 1) % 4]
       end as failure, count(*) as all_plan_days, countif(safe > 850) as above_850
from results join days using(day) join scores using(plan)
where cause <> 0 group by all order by season, all_plan_days desc, failure
