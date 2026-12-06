# Deploying When R U Free

Target: `https://whenrufree.windthorndevelopment.com`. One Railway service, one container, one process, no variables to set.
Who clicks dashboards, DNS shapes and Railway behaviour live in the vault, not here:
`C:\Users\Admin\Documents\Obsidian\website-deployments\_shared\` (`platform.md`, `dns-recipes.md`, `backend.md`).
This site's record: `...\website-deployments\sites\windthorndevelopment-whenrufree\`.

## 1. Railway (owner clicks)

1. New Service -> GitHub Repo -> `jobfinderbyivan/when-r-u-free`. It builds the root `Dockerfile`; a failed build is a failed test.
2. `railway.json` in the repo sets the healthcheck path `/health` and one replica. Serverless off.
3. Settings -> Volumes -> New Volume at `/app/data`, before anyone shares a link: every schedule is one SQLite file there.
4. Generate Domain, open `/health`: `{"ok": true, "commit": "<git rev-parse --short=7 HEAD>", ...}`.

## 2. Domain (owner clicks)

Railway -> Custom Domain `whenrufree.windthorndevelopment.com`, then at Spaceship add the CNAME `whenrufree` and the TXT
`_railway-verify.whenrufree` exactly as Railway shows them (the subdomain recipe in `dns-recipes.md`). Check `/health` on the domain.

## 3. After that

Every change: `ship.cmd "message"` (server tests, icon tests, commit, push). It ends after the push; the commit shows on `/health`
within a few minutes. `/palette` shows every icon colour and glyph for review on real screens.

## Later: the apps

`/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json` are added with the first app build, once the
Apple Team ID and the Android signing fingerprint exist (spec section 3). Framework: `RESEARCH.md`, section 3.
