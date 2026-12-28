-- Check for low scores without purchases, reachable wins and costly mistakes.
-- SPDX-FileCopyrightText: 2026 Kilovista contributors
-- SPDX-License-Identifier: Apache-2.0
-- W starts won the year, R starts played randomly. Two reference years enter the purchase and waste checks.
with options as (
    select *, min(cost) filter (stars = 3) over (partition by name) as cheapest_win
    from reachable
), outcomes as (
    select name, max(stars) filter (mask = owned) as unchanged,
           min(bit_count(mask - owned)) filter (cost = cheapest_win and stars = 3) as purchases,
           bool_or(cost > cheapest_win and stars < 3) as waste
    from options group by name
)
select countif(unchanged <= 1) as stuck, count(*) as starts,
       countif(name like 'W%' and purchases is not null) as winning_years,
       countif(name like 'R%' and purchases is not null) as ordinary,
       countif(purchases >= 2) as need_two, count(*) filter (waste) as can_waste,
       count(purchases) as can_win, stuck * 10 >= starts * 9 as needs_purchases,
       winning_years >= 46 and ordinary between 60 and 160 as wins_reachable,
       can_win > 0 and need_two * 3 >= can_win * 2 and can_waste * 2 >= can_win as costly_mistakes
from outcomes
