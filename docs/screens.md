<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC-BY-4.0
-->

# Screens and controls

## Header and welcome

The opening screen loads before the district data and 3D renderer. If a
download fails, **Reload page** retries the current address. **Back to start**
opens the main menu. Both controls use the selected language.

Game screens use `AppHeader`. The logo returns to Start. Cases and My years
use a back arrow. End game uses a cross. On phones the exit keeps its
accessible name when only the icon fits. The clock uses simulation time.
The gear opens [Settings](languages.md#settings) for language, currency,
clock format and units. Escape closes Settings before it affects
[navigation](navigation.md). The tutorial meter and the nurse’s connection
goal show voltage and current at the power limit. In free play the house
panel shows the current at the selected time beside the supply voltage.

The welcome is a page with focus on its heading. Its header keeps the brand,
skip link and Settings button. The paused district has no pins or input.
The three steps reserve space for decorative stills and request them only
when the welcome opens. Reduced motion disables the card fade. Free play
keeps its separate hint about levers, playback and estate selection.

## Season plan

The plan opens at the highest-risk moment. The season plan names the hardest day’s weather. Cyan means safe, amber means
borderline and red means overload. Tiles show site peaks. Map tags and cables
use the same thresholds at the selected hour. Only red tags carry warnings.
The line above **Play season** announces the forecast, including late arrivals
or a binding inverter limit.

On a campaign day the battery shows its charge at the start of the selected quarter.
An empty battery has a dim amber frame and no bars. One bar means 1–49%, two mean
50–99% and three mean 100%. The battery marker’s accessible name in the tag gives
screen readers the exact percentage. The number stays off screen and changes silently.
The marker shows three bars while waiting for the first reading.

While a revision loads, the previous forecast stays visible and the line reads
**Updating…**. Between seasons the old readings dim and weather and alarm disappear.
An error clears the line and labels the action. The clock moves to a revised peak
in 600 ms, immediately with reduced motion. A manual time survives Back and Forward
within the season.

Three fixed stress days replay on the same map for three seconds each. Skip or the last sample
opens the result. Reduced motion skips the replay.

## Start and cases

On Start, **My years** (star) and **How to play** (info) sit side by side below Play.
Start lists available residents’ cases in play order below these buttons.
Each row shows **New** until the first score, then three star positions.
The first unfinished case has a highlighted **Next** row and the only named
map pin. The other pins show just their icons.
All pins keep 44 px targets. On phones the list scrolls with the page down to **Free play**.
Its second line explains that sliders let players try the grid without stars.
The district heading changes from **Riverside** to **Free play** above **Back to start**.

The shared case panel uses icon rows for named rules, a single row of equal
tiles for short choices and a slider for longer ranges of hours. The phase heading receives
focus on plan, playback and result. Language changes keep the current phase.
The tutorial and cases share a result panel. A cyan win or red loss takes
focus and announces the star count. Three stars are required. Every missed
goal has a cross, a red frame and a value against its target or the shortfall. Only the first
miss explains the cause. The tutorial bill compares the cost with the cheapest
winning choice, or says that the car lacks charge.

One hint points to a setting and quotes the previous attempt. Case hints
use the available winning choices. The pump hint skips settings with the
same peak. The hint stays above the controls through edits and
language changes until the next run. The settings heading announces it.
On phones the scene keeps at least 120 px. Short screens and expanded
help allow page scrolling. Each phase starts at the top.

Winning **One car, one night** leads to autumn. In the other five cases, winning
or skipping leads to the next unfinished one of the five, wrapping back to the first.
With no other unfinished case, Skip disappears and a win offers
**Play a year in Riverside**.
Every result offers **Back to Riverside**. Values keep units beside numbers.

## Season and year results

In the season header, circles become ticks or crosses when the result arrives.
The header and season rows announce which goals the player meets. When an overload
reduces two met goals to one star, the verdict explains the cap in place of the season line.

When the server explains an overload, the red Grid row shows that reason. A finale day shows
its reason below the site and load only when one is available.

Season and year results share the focused verdict. Above three stars the
score uses one star beside the count and total. A failed grid takes priority
over other misses. The key moment stays beside the season goals. On phones
the hint comes first. The next plan marks the suggested purchase or setting
and ticks the hint when followed. A replay reminder appears only
without fresh advice. A followed reminder stays ticked through the plan.
Late advice respects a tab the player has selected. The phone map takes
the space left by shorter results, from 120 px up to 32% of viewport height.

An overloaded year offers **Play the year again** first. A clear year leads
to **Riverside in five years**. Each also offers the other and **End game**.
The bill and model notes share one closed disclosure. Year details open
separately on the year screen.

## Playback

Playback uses a fractional display clock. Between quarter-hour readings,
DOM controls and scene uniforms move independently of React commits.

Results and alarms use the unrounded samples. Slow clocks
show minutes. Reduced motion uses steps or skips playback. Each trial
day starts afresh and hidden time does not accumulate.

Live readings use tabular figures and a hidden sizing row in the same font.
The slot covers the full playback series, including reverse flow. If rounding
would hide which side of a limit a reading is on, a comparison sign preserves
that distinction. The alarm still uses the unrounded sample.

The [browser suite](development.md#browser-and-api-tests) checks English and
Polish on desktop and phone. See also [navigation rules](navigation.md).

## Riverside in five years

The year summary opens a separate finale. Summer equipment stays locked.
Savings and one grant pay for removable upgrades and staggered timers.
Each site shows its highest seasonal forecast and the season that produced it.
The goal is to keep every site below 100%. The forecast guides the player
without guaranteeing a star. Cards preview purchases and returns, even when
funds are short. Settings preview the other choice. A rise to 100% or above
takes priority, followed by a change at the current peak, then the largest
change. Two preview requests can run together, leaving room for a click.

The four grids share one canvas. Days arrive in server order over six seconds.
The first and last hundred each take 0.8 seconds.
The map samples one evening per season to avoid rapid lighting changes.
Skip and reduced motion reveal the full result. A larger red dot marks
a bad day. Arrow keys move between adjacent cells, including across
seasons. Enter or Space opens the selected day. Touch and drag to magnify
nearby cells. A tap or quick drag opens the day. Hold for at least 450 ms
to preview a dot without opening it. Back restores the selected dot.

One star passes the finale. The focused verdict announces the finale stars.
A loss gives the first threshold. A pass gives the gap to the next star.
At three stars the result omits the cause and hint and leads with **Play the
year again**. On compact screens the record shares the save status line.

Each bad day identifies its worst problem. The game counts each site’s codes across
all seasons. An estate or substation with more than half the bad days
gets a named cause, a purchase tab and a forecast marker. When missed departures
make up more than half, the result names them without a tab or marker. Only a loss gets
a map alarm. Without a target, the result points to a red dot. The shop
updates site advice after every edit and refund. Substation advice checks the larger
station and estate insulation. It lists only missing upgrades. If none are
missing, the hint disappears. If none are affordable, it suggests a refund.

**Change purchases** keeps the basket, settings, best score and day series.
**Return purchases** refunds only finale upgrades. The timer fee still applies
when selected. The marker clears on the first purchase, return or settings
change. Each purchase shows the difference in safe days without that upgrade.
These effects can overlap. Comparisons share the plan cache and run three at a time.

## Rival comparison

The finale result offers a challenge even after three stars. The browser keeps
the completed seasons, trial seed and submission key in the challenge history
entry. [Reload](navigation.md) can resume a challenge.
Back or Cancel leaves the race and cancels
unfinished work. After 20 seconds without progress the race shows a waiting
message. A fast answer still leaves the race visible for three seconds.

At equal total stars a gap of up to five safe days counts as a tie.
The verdict reports a tie or a rival win. Two rows compare whole-year
stars and safe days separately. A year can lose on stars with more safe days.
Every answer offers **Back to the result**. An unfinished run returns to the
unchanged result with a note. Cancel and Back return silently.

The single calendar compares the same 1,000 days. Small dots mark shared safe
days, gold marks days only the rival saved, cyan rings mark days only the player
saved and red rings mark shared misses. Picking a day opens the player's trace.
The comparison heading takes focus. Reduced motion keeps round updates and
removes trails and the win pulse.

Finale advice restores the player's basket and marks choices without spending
credits. Year advice follows the player into the matching season of the next
game. The worker availability check only disables the challenge.

When changes work together, equal chips and shop marks identify the set.
Gold dots show which tabs still have changes open. A live count in the plan
footer follows edits and returns. The race counts completed portions in each round
and shows survivors after the first cut.

## My years

Start shows the number of [saved years](local-data.md#my-years) when there
are any. Open a year to rename it, copy its code or delete it.
The details calculate finale stars from safe days. A passing year keeps
a plain site marker. A loss shows an alarm.
Advice appears in a hint. Comparisons lead with the gap or tie and put
any upgrade credit below the heading.

The list shows each season’s safe share. The same keyboard and touch picker
follows days from the four seasons into 40 temperature columns, brightest first.
Reduced motion skips the move. A sentence explains the losses.
**What would have helped?** marks rescued days in gold when a change helps.
**Try this change** opens the saved plan and marks the change. Comparison
uses the newer year’s weather and replays the plan that missed a selected day.
An upgrade earns credit when removing it loses more than five saved days
in one season and those days account for at least half of all saves.
