-- Watch for a simple buying rule that wins from many winning years.
-- SPDX-FileCopyrightText: 2026 Kilovista contributors
-- SPDX-License-Identifier: Apache-2.0
select count(distinct name) filter (mask = station_first) as station_wins,
       count(distinct name) filter (mask = cheapest) as cheap_wins,
       count(distinct name) filter (mask = dearest) as dear_wins,
       count(distinct name) filter (mask = local_first) as local_wins,
       greatest(station_wins, cheap_wins, dear_wins, local_wins) <= 14 as simple_rules_limited
from reachable where name like 'W%' and stars = 3
