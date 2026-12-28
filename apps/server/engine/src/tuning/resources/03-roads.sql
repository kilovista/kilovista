-- Look for affordable three-star routes with no purchases in common.
-- SPDX-FileCopyrightText: 2026 Kilovista contributors
-- SPDX-License-Identifier: Apache-2.0
with wins as (select distinct mask from scores where affordable and stars = 3),
roads as (from minimal('wins'))
select count(*) over () as routes, string_agg(item, ', ' order by bit)
           as minimal_purchases,
       (select count(*) from roads b where (b.mask & a.mask) = 0 and b.mask <> a.mask)
           as disjoint_alternatives,
       (select count(*) from roads x join roads y on x.mask < y.mask and (x.mask & y.mask) = 0)
           as disjoint_pairs
from roads a left join items on (mask & bit) <> 0 group by a.mask order by a.mask
