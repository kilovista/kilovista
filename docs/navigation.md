<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC-BY-4.0
-->

# Navigation

## Addresses

`?case=<id>` opens one of the [five cases after the tutorial](simulation.md#residents-cases).

Free play reads `night`, `timers` and `battery`
from the initial address before requesting a day.
`?world=district` opens the map and `level=block` selects Block C.
`?world=estate` and `?world=estate&estate=A` both open Estate A. Use `estate=B`
for Estate B and `house` for a local house index. Zooming preserves the levers
and reuses the [same district day](api.md#read-a-free-play-district-day).

## History

[EntryRoutes](../apps/web/src/navigation/EntryRoutes.tsx) opens Riverside Start at the bare address.
An unknown world or case opens Start. The router clears
the query and fragment with `replaceState`, so Back returns to the preceding page.

The logo links to `/`. An ordinary click stays in the current document.
On Start it leaves history unchanged. In free play it opens Start, pushing
the bare address when leaving a world URL. In every case, including **One car,
one night**, it follows the Riverside exit. During a campaign or finale it
follows End game, including while watching a day. If the run began in My years,
the logo also leaves the archive. In My years it goes all the
way to Start from the list, a year or a comparison. Modified clicks and
middle clicks keep the browser’s native link behavior.

On a first visit to bare Start, the welcome uses the current entry. Leaving it
records `kilovista.welcome` as `shown`, in memory if storage fails. Deep links
and history entries for Start or free play skip the automatic welcome.
Escape or the logo opens Start.

**How to play** pushes one same-address entry. Back, Escape or **Back to start**
returns focus to **How to play**. Forward restores the welcome in this session.
Starting the tutorial or year replaces a reopened welcome entry and pushes from
the automatic welcome. In either case Back leads to Start. The year button on
Start always opens the campaign. **One car, one night** opens the tutorial.

**My years** opens the local list in a same-address history entry. Opening a
year or comparison adds another entry. Back from a day returns to that view,
then to the list and Start. Forward restores the watched day and plan.
Reloading an archive entry or revisiting a deleted year opens the list.
After a reload on the list or in an ordinary game, Forward to a game,
plan or result from another page load shows Start.
Choose **Enter a code** in **My years** to import a [shared year](local-data.md#my-years).
The form and the code never change the address.

**One car, one night** uses the same address as Start. Each of the other five
pins or rows pushes one `?case=<id>` entry. Moving to another case replaces it.
Starting the year clears the query. Setting changes,
playback, results and retries stay in that entry. Back restores Start. Reload and
Forward open the default plan. Escape or the Riverside button returns to the
previous Start entry. A direct case link adds Start underneath the case so that
Back also works after continuing to the year.
Unknown cases and case queries with additional parameters return to Start,
including on a first visit.

The **Free play** row pushes one entry at `/` with `{ freePlay: true }`.
Reload restores the map. Browser Back, **Back to start** and the logo return
to the same Start entry. Forward reopens the map. Repeated trips from
Start reuse that history position. Escape on the district map does nothing.

Changing a lever replaces the map entry with its `?world=district` URL.
From any `?world=` address, the logo pushes Start at `/`. The district’s
**Back to start** button does the same. Back then restores the world view
with its settings. For example, opening the row, changing a lever and exiting
leaves Start, the adjusted district and Start in order. A deep link followed
by an exit leaves just the linked view and Start.

Moving between district, estate, house and block pushes an entry, including via
breadcrumbs or Escape. The **Free play** link above the heading opens
`?world=district` with the current levers from an estate, house or Block C.
Changing levers replaces the current entry. Back and Forward
restore the address in the mounted world, keeping the clock and current day.
Opening a `?world=` deep link adds no extra entry.

Starting the house case or year from Start pushes one same-address entry.
Continuing to autumn and changing seasons reuse it.
The finale plan, result, day view and rival challenge each add an entry.
Back and Escape step out one entry at a time. **End game** returns to Start
or to the **My years** view that opened the game.
Reloading a [rival challenge](screens.md#rival-comparison) restores the game
and resubmits its key when the rules match. A mismatch opens Start.
Other campaign entries rely on in-memory state.
