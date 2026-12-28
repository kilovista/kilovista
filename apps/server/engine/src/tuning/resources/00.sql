-- Shared plan scores and item names. Each bit denotes one permanent purchase.
-- SPDX-FileCopyrightText: 2026 Kilovista contributors
-- SPDX-License-Identifier: Apache-2.0
create table scores as
select *, (safe >= 850)::int + (safe >= 950)::int + (safe >= 980)::int as stars
from plans join (select plan, countif(cause = 0) as safe from results group by plan) using(plan);

create view items as
select 1 << (position - 1)::int as bit, item
from unnest(['Coordination A','Coordination B','Battery A','Battery B','Station battery',
             'Transformer A','Transformer B','Inverter A','Inverter B','Station',
             'Insulation A','Insulation B']) with ordinality as kit(item, position);

-- A campaign keeps all summer purchases. Budget includes their value.
create table reachable as
select s.*, p.* from starts s join scores p on (mask & owned) = owned and cost <= budget;

create macro minimal(wins) as table
select distinct a.mask from query_table(wins) a
anti join query_table(wins) b on (a.mask & b.mask) = b.mask and a.mask <> b.mask;
