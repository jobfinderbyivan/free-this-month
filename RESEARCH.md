# Free This Month — research (2026-12-05)

Labels: `[cited]` link opened this session, `[calculated]` working shown, `[judgment]` my call. Sources are numbered S1.. at the bottom, each with its check date. Vendor blogs are marked as such.

## 1. Existing tools

| Tool | Sign-up needed? | Day vs hour | How friends join | What's cluttered | What's delightful |
|---|---|---|---|---|---|
| When2meet | No [cited S3] | Hour grid; the home page shows a date grid for 2026-12-06 to 2027-01-03 [cited S3] | Link | Unchanged since 2008, poor on phones, no accounts (vendor blog) [cited S6] | Free, instant, heat-map overlap [cited S6] |
| LettuceMeet | No login (vendor blog) [cited S6]; its own page returned only a tagline [cited S4] | Drag grid, week or specific dates [cited S6] | Link | No calendar sync, no accounts [cited S6] | Modern, mobile-friendlier When2meet-style grid [cited S6] |
| Crab Fit (GNU General Public License v3; ideas only) | Page does not say; no account per vendor blog [cited S1, S6] | Drag-select dates, then a time range and timezone [cited S1] | Organiser sends link [cited S1] | Time-range and timezone setup is the first screen [cited S1] | Live heat-map; no ads or tracking; Android app (vendor blog) [cited S1, S6]; iOS listing "Crab Fit App" has 0 ratings [cited S7] |
| Rallly (Affero GPL v3; ideas only) | Voters: name only [cited S2] | Day options or time slots [cited S2] | Link; yes / if-need-be / no votes [cited S2] | Organiser must propose options first; extras (location, video link) [cited S2]; free tier capped at 3 open polls, 1 without account [cited S2] | No-account voting; finalise and send calendar invites [cited S2] |
| Doodle | Voter sign-up not stated [cited S5] | Day or time poll; group poll, booking page, sign-up sheet [cited S5] | Link | Ads, paywall, 10-slot cap, hidden horizontal scroll [cited S8, S9] | Praised as simple for large groups [cited S8] |
| Timeful (renamed Schej) | Not verified: its page returned only a title [cited S10] | Not verified | Not verified | Not verified | Not verified; usecarly says Schej is now Timeful [cited S6] |
| Howbout (shared calendar) | Not verified | Not verified | Not verified | Not verified | 4.82 stars from 52,386 App Store ratings [cited S7] |

- App-store evidence on Doodle: users say the app "opens a web page" to create polls, polls fail to sync, free features moved behind premium [cited S9]. Trustpilot 2025-26 adds ads making the page unresponsive and the free slot allowance halved [cited S8].
- When2meet on phones: tiny targets, accidental selections, scroll fights drag. Source is vendor blogs only, no first-hand user reviews found [judgment: treat as plausible, not proven].
- Gap [judgment]: every tool above uses words and either hour grids or a poll; none is a two-week day strip with identity circles.

## 2. Borrow / avoid

Borrow:
- Name-only participation, no account (Rallly, Crab Fit, When2meet) [cited S2, S6].
- Live heat-map overlap showing how many people are free per day (Crab Fit) [cited S1].
- Link is the whole invite; no host setup screen (When2meet, Crab Fit) [judgment].
- Everyone's row visible at once, like When2meet's shared grid [cited S6].
- Three-state vote (free / if-need-be / no) as a later option, not v1 (Rallly) [cited S2, judgment].

Avoid:
- Organiser setup before the first tap (Crab Fit time range and timezone) [cited S1].
- Ads and upgrade prompts in the free flow (Doodle) [cited S8].
- App that just opens the website for core tasks (Doodle app reviews) [cited S9].
- Hour-level grids that need drag on a phone (When2meet) [cited S6, judgment].
- Slot or poll caps that appear after people have joined (Rallly 3 polls, Doodle 10 slots) [cited S2, S8].

## 3. Mobile framework

Facts as of 2026-12-05. Tauri core 2.13.0 (Nov), Dioxus 0.7.11 stable with 0.8.0-alpha.4, Capacitor 8, Crux pre-1.0 [cited S11, S12, S21, S28].

| | Tauri 2 mobile | Dioxus mobile | Crux + SwiftUI / Jetpack Compose | Capacitor |
|---|---|---|---|---|
| Universal links / Android App Links | Official deep-link plugin documents both: `apple-app-site-association` (Apple App Site Association, AASA) and `assetlinks.json` hosting, domain list in config, static only [cited S16]. Open iOS bug: URL-scheme entry lost when `gen/apple` is regenerated (opened 2026-09-21) [cited S17] | No issue or doc found [judgment: assume hand-written native code] | Native shells: plain platform code, no framework in the way [judgment] | `appUrlOpen` covers universal links and App Links; README gives no App Links setup [cited S18] |
| Share sheet | No official plugin [cited S19]; community `tauri-plugin-sharekit` 0.3.1: iOS and Android, 23 stars, 5 of 32 items documented [cited S20] | Nothing found | Native call, trivial [judgment] | Official `share` plugin [cited S21] |
| Haptics | Official plugin: impact, notification, selection; iOS and Android; needs Rust 1.94 [cited S22] | Nothing found | Native call [judgment] | Official Capacitor haptics repo exists (separate from plugin monorepo) [cited S21]; API page returned 404 [cited S23] |
| Keychain / EncryptedSharedPreferences | Official: only `stronghold` [cited S19]. Community `tauri-plugin-keyring-store` 0.1.5: iOS Keychain + Android Keystore, one owner [cited S24] | Nothing found | Native Keychain / Keystore, direct [judgment] | Community `aparajita/capacitor-secure-storage`: Keychain + Android Keystore AES-GCM, Capacitor 8 (search result only, repo not opened) [judgment] |
| Maturity | 47 open iOS issues, several Xcode 26 build failures (#15066, #16121) [cited S26] | Mobile = webview (wry) [cited S12]; 7 open mobile issues incl. "Deploying to the iOS app store" [cited S27]; 0.8 still alpha | "Pre-1.0 ... production-ready", 2.9k stars, 35 open issues [cited S28] | Official plugin monorepo for Capacitor 8 [cited S21] |
| Real App Store outcomes | None found for Tauri 2 [judgment] | None found | None found for Crux | Capacitor app rejected twice under 4.2, "sharing" not enough, thread unresolved [cited S29]; another Capacitor app passed only after adding a watchOS companion [cited S30] |
| Reuses the site's UI and SVG font | Yes | No: rewritten in Rust, still a webview | No: draw the stroke font twice, natively | Yes |
| Rust | Yes | Yes | Core only | No (JavaScript) |

- Recommendation: Tauri 2 mobile [judgment]. Deciding reasons: reuses the exact web UI and stroke font; Rust shell fits owner preference; only option with an official plugin for both link types (S16) and an official haptics plugin (S22).
- Runner-up: Capacitor [judgment]. Deciding reason: official share plugin and the most review evidence, at the cost of JavaScript and a third-party secure-storage plugin. Switch to it if the Tauri share or keyring plugin proves flaky in a spike.
- Rejected: Dioxus (no gain over Tauri, still a webview, less plugin evidence); Crux (best native fidelity but doubles the UI work for a UI that is all custom drawing) [judgment].
- Blockers [judgment]: share and Keychain are single-maintainer community plugins on Tauri, so budget a small custom Swift / Kotlin plugin; Xcode 26 build bugs are open; run a one-week spike (link into app, share, haptic, token in Keychain) before committing.

## 4. App Store Guideline 4.2 risk

- Text [cited S31]: "Your app should include features, content, and UI that elevate it beyond a repackaged website. If your app is not particularly useful, unique, or "app-like," it doesn't belong on the App Store."
- Risk is real: reviewers wrote that "push notifications, Core Location, or sharing do not provide a robust enough experience" [cited S29, S32]. One share sheet or haptic alone will not carry the app [judgment].
- Native features to ship in v1 [judgment]:
  - Universal links open `/s/{slug}` straight into the schedule, no browser hop.
  - Share sheet from the schedule, with the link.
  - Haptic tick on each day tap and a distinct one on save.
  - On-device "my schedules" list, backed by the Keychain edit tokens, works with no network.
  - Offline: last-loaded schedule readable with no connection.
- Extra lifts the evidence suggests [judgment]: a second app surface (the watchOS companion got a Capacitor app through [cited S30]; a home-screen widget showing the next free day is the cheaper analogue); native local notification when a friend adds a row; make the app's first screen the "my schedules" list, not a web page.
- Process [judgment]: write plain-language App Review notes naming each native feature and where to tap it; reviewers judge what they see, not the implementation [cited S29].
- No-words UI note [judgment]: App Store Connect still needs text metadata; give every glyph a hidden accessibility label so VoiceOver / TalkBack work, since a wordless app fails blind users otherwise.

## 5. public-apis

- Public holidays so the picker can mark them: `caldays` (195+ countries, no key, HTTPS, CORS) or `HolidayExplore` (no key) [cited S33]. Stays OFF unless the owner asks.

## Sources (all checked 2026-12-05)

- S1 https://crab.fit (checked 2026-12-05)
- S2 https://rallly.co (checked 2026-12-05)
- S3 https://www.when2meet.com (checked 2026-12-05)
- S4 https://lettucemeet.com (checked 2026-12-05)
- S5 https://doodle.com/en/ (checked 2026-12-05)
- S6 https://usecarly.com/blog/when2meet-alternatives/ (vendor blog; checked 2026-12-05)
- S7 https://itunes.apple.com/search?term=crab+fit&entity=software&limit=5 and ...term=when2meet..., ...term=lettucemeet... (checked 2026-12-05)
- S8 https://www.trustpilot.com/review/www.doodle.com?page=5 (checked 2026-12-05)
- S9 https://justuseapp.com/en/app/938182547/doodle-easy-scheduling/reviews (checked 2026-12-05)
- S10 https://timeful.app (checked 2026-12-05)
- S11 https://github.com/tauri-apps/tauri/releases (checked 2026-12-05)
- S12 https://github.com/DioxusLabs/dioxus/releases (checked 2026-12-05)
- S16 https://docs.rs/crate/tauri-plugin-deep-link/2.4.8/source/README.md (checked 2026-12-05; this release is marked yanked)
- S17 https://github.com/tauri-apps/plugins-workspace/issues?q=is%3Aissue+deep-link+ios (checked 2026-12-05)
- S18 https://github.com/ionic-team/capacitor-plugins/blob/main/app/README.md (checked 2026-12-05)
- S19 https://github.com/tauri-apps/plugins-workspace/tree/v2/plugins (checked 2026-12-05)
- S20 https://docs.rs/crate/tauri-plugin-sharekit/latest (checked 2026-12-05)
- S21 https://github.com/ionic-team/capacitor-plugins/tree/main (checked 2026-12-05)
- S22 https://github.com/tauri-apps/plugins-workspace/tree/v2/plugins/haptics (checked 2026-12-05)
- S23 https://github.com/ionic-team/capacitor-plugins/blob/main/haptics/README.md returned 404 (checked 2026-12-05)
- S24 https://docs.rs/crate/tauri-plugin-keyring-store/0.1.5 (checked 2026-12-05)
- S26 https://github.com/tauri-apps/tauri/issues?q=is%3Aissue+is%3Aopen+label%3A%22platform%3A+iOS%22 (checked 2026-12-05)
- S27 https://github.com/DioxusLabs/dioxus/issues?q=is%3Aissue+is%3Aopen+label%3Amobile (checked 2026-12-05)
- S28 https://github.com/redbadger/crux (checked 2026-12-05)
- S29 https://developer.apple.com/forums/thread/812889 (checked 2026-12-05)
- S30 https://scribe.disroot.org/post/7369014 (checked 2026-12-05)
- S31 https://developer.apple.com/app-store/review/guidelines/ (checked 2026-12-05)
- S32 https://developer.apple.com/forums/thread/835422 (checked 2026-12-05)
- S33 https://raw.githubusercontent.com/public-apis/public-apis/master/README.md, from https://github.com/public-apis/public-apis (checked 2026-12-05)
