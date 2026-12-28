-- Check the difficulty curve with all annual income and the grant available.
-- SPDX-FileCopyrightText: 2026 Kilovista contributors
-- SPDX-License-Identifier: Apache-2.0
select n as stars, count(plan) as affordable_plans
from range(4) t(n) left join scores on stars = n and affordable group by n order by n
