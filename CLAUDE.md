# When R U Free

Wordless availability picker, one week at a time, up to four weeks. Spec: `Project title - let's find a time.md` in this folder (vault only, not in git).
Research: `RESEARCH.md`. Deploy: `DEPLOY.md`. Run locally: `py -3 server/app.py` (http://localhost:8000).

## Rules

- No words on screen except weekday names, day numbers, the NAME placeholder and TENTATIVE, which flashes only when a day goes back to tentative. Controls are icons; hidden `aria-label`s stay.
- Every visible letter is drawn in code: names by `site/namefont.js`, everything else by `site/glyphs.js`. No font file anywhere (`font-src 'none'`). A new character needs a glyph in both.
- `site/icon.js` tables are frozen: one changed entry changes everyone's icon. `node test/icon.test.js` holds the spec vectors.
- Standard library only (Python 3.12 in the image, 3.14 here); plain JS modules, no build step, no dependencies.
- Nothing polls: other people's rows reload on `visibilitychange`.

## Decisions

| Date | Decision | Why | From |
|---|---|---|---|
| 2026-12-05 | Name "When R U Free"; no text on screen but days, dates and the name field; lettering drawn in code, no existing font | | owner, in chat |
| 2026-12-05 | Standard-library Python + SQLite on a Railway volume, instead of the spec's Rust, axum and PostgreSQL | No Rust or C toolchain on this PC; house pattern (Interface Eras); one service, no database service: lowest cost | agent, under the owner's "smartest, simplest, low cost-to-host" |
| 2026-12-05 | Icon math in one JS module that the web and the later app shells share | Same code means identical colours by construction | agent |
| 2026-12-05 | No home screen or footer: `/` opens a new chart | The home button and footer link were words | agent, from the owner's no-text rule |
| 2026-12-05 | Weekdays as two letters (MO TU WE TH FR SA SU) | "Just the words of the Days"; single letters repeat T and S | agent |
| 2026-12-05 | Lowercase draws as small caps; accents draw; letters outside A-Z draw as a diamond | The app's own lettering must draw whatever is typed | agent |
| 2026-12-05 | The browser picks the 10-character slug | The share sheet must open inside the tap, before any network wait | agent |
| 2026-12-05 | Subdomain `whenrufree.windthorndevelopment.com` | Follows the new name | agent; owner to confirm |
| 2026-12-05 | Private repo `jobfinderbyivan/when-r-u-free`, pushed | | owner, in chat ("Yes") |
| 2026-12-05 | Apps: Tauri 2 recommended, not started | `RESEARCH.md` section 3; needs a Mac, an Apple Team ID and an Android signing key | agent; owner to confirm |
| 2026-12-06 | Days cycle tentative (default, blank) -> yes (tick, mild green) -> no (X, mild red); TENTATIVE flashes on the way back to blank | | owner, in chat |
| 2026-12-06 | No-days are a second bitmask (`no` in the API, `nomask` in SQLite) beside `mask`; old rows read as no no-days | Smallest change; old clients and rows keep working | agent |
| 2026-12-06 | The best-day outline goes to the most-yes days with the fewest no | A day someone said no to shouldn't look best | agent |
| 2026-12-07 | A schedule starts as one week; swiping moves a week at a time, up to 4 weeks from the start. A week's dot shows for everyone once someone marks a day in it. The 1-week/2-week switch is gone | | owner, in chat |
| 2026-12-07 | New schedules are stored as 28 days, and the dots come from the saved marks, so nothing new is stored. Expiry stays 30 days after the last day, now the 28th. Trackpad swipes and the arrow keys also move weeks, and a dot for the next week is there for keyboards, hidden until focused | A way through the weeks that isn't a gesture | agent |
| 2026-12-07 | A sideways swipe anywhere, your own days included, changes week; a tap moves a day one step. Dragging across days no longer paints them, which overrides spec section 2 ("Drag across cells to paint several at once") | The owner's swipes on their days were painting them | owner, in chat ("I try to swipe the squares and they just fill out") |
| 2026-12-07 | Every schedule is four weeks: the server stores 28 days whatever a page sends, and older 1- and 2-week schedules grow to 28 when it starts (their expiry moves with the last day). While swiping, the dates, days and tallies follow the finger with the next week beside them, like pages side by side (a copy of the grid laid over it), and nothing fades. Past the first or last week the drag gives a quarter and springs back | Schedules made before the four weeks stopped after one swipe | owner, in chat ("It just flashes when swiping", "It should be 4", "make them not flash") |
| 2026-12-07 | The name bar shows only while one of your days is marked or you have a name; once a name is typed and the field loses focus, its line goes and the name stays, like the other rows. Tapping the name brings the line back | | owner, in chat ("Only after filling out a square will the username bar show up. And make it disappear when a username is typed") |
| 2026-12-09 | A dice button above the grid fills the name field with a random adjective and animal (24 of each, in `site/app.js`); each tap rolls a new one, the die turns a quarter, and a joined row saves the new name. Always shown | A generated name is your name, so it can be words like any typed name | owner, in chat ("Make a Button at the top to generate a random username for your schedule. Again, no words") |
| 2026-12-09 | The dice now rolls three digits (000-999), never your current name or another name in the schedule. A name comes only from the dice: the empty field takes no typing, and emptying it waits for the dice again. A rolled name can be edited, up to 20 characters in the field; the server keeps its 24 so older names still save | | owner, in chat ("usernames now to be only addable from the button", "3 digit max usernames editable, up to a max name length of 20") |
| 2026-12-09 | SA and SU are drawn bold (stroke 2.5) in orange `--we`; weekend squares are the same blue as the other days | | owner, in chat ("Make the text for SA and SUN bold and a different color... make the tiles the same as the others") |
| 2026-12-09 | The dice rolls three-letter first names (121 in `NAMES`, `site/app.js`), not digits; it picks only from names not yet in the schedule, and the list is longer than the 100-row cap so one is always free | | owner, in chat ("I want 3 letter words generated. Like Max and Tom") |
| 2026-12-09 | Names show as their colours, not letters: one rounded block per letter in order, spaces skipped, colours from the frozen `segments()` in `site/icon.js`. The name circles are gone from the rows for now; `icon()` stays for `/palette` and a later return. The name stays in each row's hidden `aria-label` | | owner, in chat ("Make the usernames just be made out of the colors instead. No circles for now") |
| 2026-12-09 | Every colour is a CSS variable made fresh at each load in `site/app.js` (`THEME`): the page in one random hue H, dark and dull; the squares bright at the opposite hue (open days H+180, yes H+250, no H+110); SA/SU bright at H+180; each name letter a random bright colour near H+180, the same letter the same colour for that load. The values in `style.css` only stand in until the script runs. Name colours no longer come from the frozen `icon.js` tables (those stay for `/palette`); `hex()` there is now exported. Overrides spec section 5 "light mode only" | | owner, in chat ("all of the UI pastel colors random in the drab, dark, dull values", "the square's values their hue opposite - bright, opposing colors", "the names, instead, also random") |
| 2026-12-09 | Baked in: yes is always bright green (OKLCH hue 145) and no always bright red (hue 27). The open-day hue stays random but at least 50 degrees from both, and the page hue stays its opposite | Yes and no keep their meaning by colour | owner, in chat ("Bake in a preset of opposing colors where there is a green value and a red value") |
| 2026-12-09 | Names are letters again, in a face of their own (`site/namefont.js`): thick flat-ended slabs for straight strokes, hairlines for horizontals and curves, round letters as stadiums; each letter in its random colour. Lowercase draws as small caps, accents draw, other characters draw as a slab in a diamond | | owner, in chat ("Make the usernames letters never designed before. Completely new typography") |
| 2026-12-09 | Greys brighter: `--mute` lightness .62-.68 to .76-.82, `--dim` .42-.48 to .54-.6, `--line` .3-.34 to .36-.4; weekday letters stroke 1.9 | | owner, in chat ("Make the grey text and UI a little bolder or brighter") |
| 2026-12-09 | The dice is now a spin-the-wheel: eight bright wedges near the name colours and a fixed pointer; a tap spins it three turns and a bit, and the name lands when it stops (1.2 s). With no name yet it wiggles every few seconds to draw a tap; reduced motion turns both off | | owner, in chat ("Make a spin the wheel to trick people into clicking it") |

Spec section 5 defaults stand unconfirmed: digit 0 coloured, case and accents folded, spaces ignored, 12 o'clock clockwise,
days only, summary row on, device-held edit token, 30-day expiry, light mode only.
