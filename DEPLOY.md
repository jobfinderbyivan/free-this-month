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

## 3. After that

Every change: `ship.cmd "message"` (server tests, icon and page-logic tests, the QA run, commit, push). It ends after the push;
the commit shows on `https://whenrufree-production.up.railway.app/health` (the live address until the subdomain is set up) within a few minutes. If it doesn't, the build failed and the old version is still serving:
`railway deployment list`, then `railway logs --build <id>` (Railway's machine can fail a test that passes here; 2026-12-22). `/palette` shows every icon colour and glyph for review on real screens.

Tests, each on its own:
- `py -3 -m unittest discover -s server`: the server and its API (the image runs these too: a red test fails the deploy).
- `npm test`: `test/icon.test.js` (icon vectors, glyph coverage) and `test/logic.test.js` (the page's pure logic, `site/logic.js`).
- `py -3 test/qa.py`: QA. A throwaway server (`QA=1`, its own database) and headless Edge click through the whole app: name,
  days, reload, weeks, title, candle, shelf and work days, a visitor joining, the firecracker. `QA=1` serves the QA page at
  `/qa` (`test/qa.html`, `test/qa.js`) and lets it hold the app in a frame; production never sets it. Open `/qa` in a visible
  browser on a `QA=1` server to watch it with animations on.

Errors are logged, never who: no address, name, title, token or schedule code (a code in a path reads `/s/~`).
- Server: stderr, which Railway keeps (service -> Deployments -> View logs). `ERROR freethismonth <commit> ...` with a traceback
  is the server's own; `WARNING ... page error {...}` is a page's, sent to `POST /api/log` by `site/report.js` (any uncaught
  error, a refused file, a 400 or 5xx from the API) or by `site/sw.js` (kind `sw ...`). `"app": "True"` means inside the phone app.
- Phone app (0.2.7 on): warnings and errors, Rust panics included, go to Android's log: with the phone on the cable,
  `adb logcat --pid=$(adb shell pidof -s com.windthorndevelopment.whenrufree)`.

## Later: the apps

`/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json` are added with the first app build, once the
Apple Team ID and the Android signing fingerprint exist (spec section 3). Framework: `RESEARCH.md`, section 3.
