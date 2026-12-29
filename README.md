# Free This Month

Find a day that works for everyone.

**[Open Free This Month](https://freethismonth.windthorndevelopment.com)** · [Android download](https://github.com/jobfinderbyivan/free-this-month/releases) · [Project page](https://windthorndevelopment.com/freethismonth)

Free and public domain, from [Windthorn Development](https://windthorndevelopment.com).

## What it does

Spin the wheel for a name, tap the days you're free, and share the link. Friends
open it, tap their days, and the best day stands out.

- Green is yes, red is no, and blank is maybe
- Four weeks, one swipe at a time
- Friends don't need the app: the link opens in any browser
- Every schedule you've opened, in one place, even offline
- Mark your work days once and see them everywhere
- Light the candle and a schedule deletes itself

Every control is an icon, which flashes a short description as you use it (you can
turn that off in the shelf's settings), and every letter is drawn in code.

No accounts, no ads, no cookies and no tracking. A schedule is deleted 30 days after
its last day. Anyone with a schedule's link can see its title, names and days, so
share it only with people who should. The full
[privacy policy](https://freethismonth.windthorndevelopment.com/privacy) says what
is kept and for how long.

## Use it

It runs in any browser at https://freethismonth.windthorndevelopment.com, on a phone
or a computer. Nothing to install.

**Android:** download the `.apk` from
[Releases](https://github.com/jobfinderbyivan/free-this-month/releases) and open it
on your phone. Each release says how to install it and how to check the download.
You need Android 7 or newer on a 64-bit phone.

The Android app shows the live site, so most changes reach it without a new
download. Once it has been online it opens offline too, and the schedules you've
opened show as they last looked. Making or joining a schedule needs a connection.
For a new version of the app itself, download the newer `.apk` and install it over
the old one.

Each time the Android app opens or comes back on screen, it looks on your Wi-Fi
network for our update server. If something there answers as one, the app sends it
your phone's model, a random install ID and the app's version, and can download and
install a newer version from it: on Android 12 and newer, once you have allowed it,
without asking. Android installs an update only if it is signed with our key. The
helper that does this is not in this repository (see below).

**iPhone:** coming soon.

## How the code is laid out

| Folder | What is in it |
|---|---|
| `server/` | The server, one small Rust program (axum, with SQLite built in) that carries the page inside it. Its tests are in `server/src/tests.rs`. |
| `site/` | The page: plain JavaScript modules, no build step and no dependencies. `glyphs.js` draws every letter, `sw.js` keeps the offline copies, `privacy.html` is the privacy policy. |
| `app/` | The phone apps: a Tauri 2 shell in `app/src-tauri`, and the App Store listing in `app/store`. |
| `test/` | The page's logic and icon tests (Node), and a QA run that clicks through the whole app in a real browser. |

The `Dockerfile` builds the production image and runs the server tests on the way:
a failing test fails the build.

## Run it locally

You need Rust 1.85 or newer. The repository's `.cargo/config.toml` sends builds to a
folder on the maintainer's PC, so first point Cargo at a folder of your own:

```sh
export CARGO_TARGET_DIR=target              # PowerShell: $env:CARGO_TARGET_DIR = "target"
cargo run --manifest-path server/Cargo.toml
```

Then open http://localhost:8000. It reads `PORT` (default 8000), `HOST` (default
127.0.0.1) and `DATA_DIR` (the folder for its database, `free.db`; default
`server/`).

## Run the tests

```sh
cargo test --manifest-path server/Cargo.toml   # the server and its API
npm test                                       # icon vectors, glyph coverage and the page's logic; needs Node, nothing to install
py -3 test/qa.py                               # on Windows: the whole app, clicked through in headless Microsoft Edge
```

Set `CARGO_TARGET_DIR` first here too. The QA run starts its own server with a
throwaway database and looks for Edge where Windows installs it. Without Edge it
says so and exits with code 2; you can then start the server with `QA=1` and open
`/qa` in a browser to watch the same steps.

The Android app is built in `app/src-tauri` with
`cargo tauri android build --apk --target aarch64 x86_64`. It also compiles a small
update helper that is kept outside this repository (see
`app/src-tauri/gen/android/app/build.gradle.kts`), so it does not build from this
repository alone yet.

## Licence

Public domain, under the Unlicense: see [LICENSE](LICENSE). The one exception is the
Gradle wrapper (`gradlew`, `gradlew.bat` and `gradle/wrapper/gradle-wrapper.jar` in
`app/src-tauri/gen/android`), which belongs to Gradle and stays under the Apache
License 2.0: see [NOTICE](NOTICE). The Android app also includes third-party
libraries, such as Tauri and AndroidX, under their own licences.
