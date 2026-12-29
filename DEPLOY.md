# Deploying Free This Month

Target: `https://freethismonth.windthorndevelopment.com`. One Railway service, one container, one process, no variables to set.
Who clicks dashboards, DNS shapes and Railway behaviour live in the vault, not here:
`C:\Users\Admin\Documents\Obsidian\website-deployments\_shared\` (`platform.md`, `dns-recipes.md`, `backend.md`).
This site's record: `...\website-deployments\sites\windthorndevelopment-whenrufree\`.

## 1. Railway (owner clicks)

1. New Service -> GitHub Repo -> `jobfinderbyivan/when-r-u-free`. It builds the root `Dockerfile`; a failed build is a failed test.
2. Settings -> Deploy -> Healthcheck Path `/health`. Serverless off.
3. Settings -> Volumes -> New Volume at `/app/data`, before anyone shares a link: every schedule is one SQLite file there.
4. Generate Domain, open `/health`: `{"ok": true, "commit": "<git rev-parse --short=7 HEAD>", ...}`.

## 2. Domain (owner clicks)

Railway -> Custom Domain `freethismonth.windthorndevelopment.com`, then at Spaceship add the CNAME `freethismonth` and the TXT
`_railway-verify.freethismonth` exactly as Railway shows them (the subdomain recipe in `dns-recipes.md`). Check `/health` on the domain.
`whenrufree-production.up.railway.app` stays up: older links use it, and so do Android apps before 0.2.10, which open it first and are moved to the domain with
what the phone keeps. From 0.2.10 the app starts at the domain and goes there once, only if that move hasn't happened yet
(end of `site/report.js`). Browsers are not redirected, since what they keep (edit keys, the shelf) belongs to the address it was
made on. Links copied there are the domain's (`home`, `site/app.js`).
Android builds: `cargo tauri android build --apk --target aarch64 x86_64` in `app/src-tauri` (all four targets nearly double the size), then
`py -3 "../Home Dock/publish.py" <apk>`.

## 3. After that

Every change: `ship.cmd "message"` (server tests, icon and page-logic tests, the QA run, commit, push). It ends after the push;
the commit shows on `https://freethismonth.windthorndevelopment.com/health` within a few minutes. If it doesn't, the build failed and the old version is still serving:
`railway deployment list`, then `railway logs --build <id>` (Railway's machine can fail a test that passes here; 2026-12-22). `/palette` shows every icon colour and glyph for review on real screens.

Tests, each on its own:
- `cargo test --manifest-path server/Cargo.toml`: the server and its API (the image runs these too: a red test fails the deploy).
- `npm test`: `test/icon.test.js` (icon vectors, glyph coverage) and `test/logic.test.js` (the page's pure logic, `site/logic.js`).
- `py -3 test/qa.py`: QA. A throwaway server (`QA=1`, its own database) and headless Edge click through the whole app: name,
  days, reload, weeks, title, candle, shelf and work days, a visitor joining, the firecracker. `QA=1` serves the QA page at
  `/qa` (`test/qa.html`, `test/qa.js`) and lets it hold the app in a frame; production never sets it. Open `/qa` in a visible
  browser on a `QA=1` server to watch it with animations on.

Errors are logged, never who: no address, name, title, token or schedule code (a code in a path reads `/s/~`).
- Server: stderr, which Railway keeps (service -> Deployments -> View logs). `ERROR freethismonth <commit> ...`
  is the server's own; `WARNING ... page error {...}` is a page's, sent to `POST /api/log` by `site/report.js` (any uncaught
  error, a refused file, a 400 or 5xx from the API) or by `site/sw.js` (kind `sw ...`). `"app":"true"` means inside a phone app.
- Phone app (0.2.7 on): warnings and errors, Rust panics included, go to Android's log: with the phone on the cable,
  `adb logcat --pid=$(adb shell pidof -s com.windthorndevelopment.whenrufree)`.

## 4. The iPhone app

It carries the page inside it and calls the live server's API, so put a server change it needs live first, and send a page
change to iPhones with a new version. To the App Store, straight from the code, no TestFlight:

    git tag v1.0.0
    git push origin v1.0.0

`.github/workflows/iphone.yml` then builds it on GitHub's Mac, uploads it and submits it to Apple with the listing in
`app/store/`; once Apple approves, it goes live by itself. Each tag is a higher version than the last. Before a tag, write
what changed in `app/store/metadata/en-US/release_notes.txt`. A push to the branch `iphone-check` submits
nothing: it builds the app, opens it on a simulated iPhone and keeps a picture of it with the run.

Once, by the owner:
1. App ID `com.windthorndevelopment.freethismonth` with Associated Domains: https://developer.apple.com/account/resources/identifiers/add/bundleId
2. The app's record (Name `Free This Month`, SKU `freethismonth`): https://appstoreconnect.apple.com/apps
3. An App Store Connect API key with Admin access: https://appstoreconnect.apple.com/access/integrations/api
4. Its three values as the repo's secrets `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_KEY` (the .p8 file's whole text): https://github.com/jobfinderbyivan/when-r-u-free/settings/secrets/actions
5. In the app's record: App Privacy (Name, Other User Content, Other Diagnostic Data; for the app to work; not linked to
   identity; not for tracking), the countries, and the contact App Review can call.

Where things are: `app/src-tauri/tauri.ios.conf.json` (id, team, what the page may reach), `app/src-tauri/ios/` (icon list,
privacy manifest), `app/store/rating.json` (age rating), `app/store/screenshots/` (6.9-inch, 1320 x 2868). The server's
`/.well-known/apple-app-site-association` is what makes schedule links open in the app; Android's `assetlinks.json` isn't made yet.
