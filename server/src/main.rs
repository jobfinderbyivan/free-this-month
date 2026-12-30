//! Free This Month server: the page (site/, built into this program) and the schedules API, over one SQLite file.
//!
//! Run:  cargo run --manifest-path server/Cargo.toml   (http://localhost:8000)
//! Env:  PORT (8000), HOST (127.0.0.1; the image sets 0.0.0.0), DATA_DIR (holds free.db; default server/),
//!       TRUST_PROXY=1 behind Railway, QA=1 only from test/qa.py.
//!
//! Privacy: no accounts, cookies or access logs. Errors go to stderr: what failed, where and the version, never an address,
//! name, title, token or schedule code. Stored: per schedule its slug, dates, title, name-address and self-destruct; per person
//! the name, the days, a SHA-256 of their edit token and two timestamps. IP addresses live only in the in-memory rate limits.
//! A schedule goes 30 days after its last day, or when its self-destruct runs out: at the next save, or when asked for.
use axum::{
    Router,
    body::{Body, Bytes, HttpBody, to_bytes},
    extract::{ConnectInfo, FromRequest, Path, Request, State},
    http::{HeaderMap, HeaderValue, Method, StatusCode, header::*},
    middleware::{Next, from_fn_with_state},
    response::{
        IntoResponse, Response,
        sse::{Event, KeepAlive, Sse},
    },
    routing::{get, post, put},
};
use rusqlite::{Connection, OptionalExtension, Transaction, TransactionBehavior::Immediate, params};
use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    convert::Infallible,
    env, fs,
    net::{IpAddr, Ipv6Addr, SocketAddr},
    path::PathBuf,
    sync::{Arc, Mutex, PoisonError},
    time::{Duration, Instant, SystemTime},
};
use tokio::sync::broadcast::{self, error::RecvError};
use unicode_normalization::{UnicodeNormalization, char::is_combining_mark};

#[cfg(test)]
mod tests;

macro_rules! site {
    ($($name:literal $kind:literal),* $(,)?) => { &[$((concat!("/", $name), $kind, include_bytes!(concat!("../../site/", $name)))),*] };
}
const SITE: &[(&str, &str, &[u8])] = site![
    "index.html" "text/html; charset=utf-8", "privacy.html" "text/html; charset=utf-8", "style.css" "text/css", "favicon.svg" "image/svg+xml",
    "app.js" "text/javascript", "glyphs.js" "text/javascript", "icon.js" "text/javascript", "logic.js" "text/javascript",
    "namefont.js" "text/javascript", "report.js" "text/javascript", "sw.js" "text/javascript",
];
// Only its own files. font-src 'none': every letter on screen is drawn by site/glyphs.js.
const CSP: &str = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'none'; \
    connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors ";
/// Where the phone app's own copy of the page runs (iPhone; Windows and Android): the only other origins that may call the API.
const APPS: [&str; 2] = ["tauri://localhost", "http://tauri.localhost"];
/// Tells iPhones that a schedule's link opens in the app (Apple team and app id, from app/src-tauri/tauri.ios.conf.json).
const APPLE: &str = r#"{"applinks":{"details":[{"appIDs":["UD85969DR2.com.windthorndevelopment.freethismonth"],"components":[{"/":"/s/*"}]}]}}"#;
const MAX_BODY: usize = 4096;
const MAX_SCHEDULES: i64 = 200_000;
const MAX_LISTENERS: usize = 2_000; // shortcut: pages listening at once (see live()), until more people use it at the same moment
const MAX_PEOPLE: i64 = 121; // one for each of the wheel's names (NAMES in site/app.js)
const FUSES: [i64; 5] = [0, 59, 86400, 604800, 2592000]; // off, 59 seconds, a day, a week, 30 days
const SCHEMA: &str = "PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS schedules(slug TEXT PRIMARY KEY, start TEXT NOT NULL, days INTEGER NOT NULL, created INTEGER NOT NULL,
  fuse INTEGER, doom INTEGER, title TEXT, alias TEXT, maker INTEGER);
CREATE TABLE IF NOT EXISTS people(id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, name TEXT NOT NULL,
  mask INTEGER NOT NULL, tok TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, nomask INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS people_slug ON people(slug, id);
CREATE UNIQUE INDEX IF NOT EXISTS schedules_alias ON schedules(alias COLLATE NOCASE);";
/// 30 days after the last day, or sooner when its maker lit a fuse (doom: when it runs out, Unix seconds).
const LIVE: &str = "(date(start, '+' || (days + 29) || ' days') >= date('now') AND (doom IS NULL OR doom > unixepoch()))";

struct App {
    db: Mutex<Db>,
    hits: Mutex<HashMap<(Limit, IpAddr), (Instant, u32)>>,
    files: HashMap<&'static str, File>,
    dir: PathBuf,
    commit: String,
    proxy: bool,
    qa: bool,
    /// Every change to a schedule: (its code, the page that made it).
    news: broadcast::Sender<(String, String)>,
}
struct Db {
    con: Connection,
    tidied: Instant,
}
struct File {
    kind: &'static str,
    tag: String,
    body: Bytes,
}
/// Requests per client address in a fixed window: how many, in how many seconds.
#[derive(Clone, Copy, PartialEq, Eq, Hash)]
enum Limit {
    Create = 10,
    Row = 300,
    Read = 240,
    Log = 20,
}
struct Fail(StatusCode, &'static str);
type Answer = Result<Response, Fail>;
const GONE: Fail = Fail(StatusCode::NOT_FOUND, "not found");
const fn bad(why: &'static str) -> Fail {
    Fail(StatusCode::BAD_REQUEST, why)
}

impl IntoResponse for Fail {
    fn into_response(self) -> Response {
        reply(self.0, json!({ "error": self.1 }))
    }
}
impl<E: std::error::Error> From<E> for Fail {
    fn from(e: E) -> Self {
        log("ERROR", &format!("request failed: {e}")); // the cause is logged here, never sent back
        Fail(StatusCode::INTERNAL_SERVER_ERROR, "server error")
    }
}

fn reply(code: StatusCode, body: Value) -> Response {
    (code, [(CONTENT_TYPE, "application/json; charset=utf-8"), (CACHE_CONTROL, "no-store")], body.to_string()).into_response()
}
fn commit() -> String {
    env::var("RAILWAY_GIT_COMMIT_SHA").ok().and_then(|c| c.get(..7).map(String::from)).unwrap_or("local".into())
}
fn log(level: &str, what: &str) {
    eprintln!("{level} freethismonth {} {what}", commit()); // Railway keeps stderr and adds the time
}
fn now() -> i64 {
    SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64)
}
fn sha(s: &[u8]) -> String {
    Sha256::digest(s).iter().map(|b| format!("{b:02x}")).collect()
}

// --- what people type ---------------------------------------------------

fn allowed(c: char) -> bool {
    c.is_ascii_digit() || "-_.'&+!?@#".contains(c) || is_combining_mark(c) || (c.is_alphabetic() && !c.is_numeric())
}
/// As site/icon.js: NFKC, spaces collapsed, then only letters (with their marks), digits and ten specials.
fn clean(s: &str) -> Option<String> {
    let s = s.nfkc().collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ");
    s.chars().all(|c| c == ' ' || allowed(c)).then_some(s)
}
/// 1 to 24 characters, spaces not counted, and not marks alone.
fn clean_name(s: &str) -> Option<String> {
    clean(s).filter(|s| {
        let c = || s.chars().filter(|c| *c != ' ');
        (1..=24).contains(&c().count()) && !c().all(is_combining_mark)
    })
}
/// Up to 40, spaces included; empty for none.
fn clean_title(s: &str) -> Option<String> {
    clean(s).filter(|s| s.chars().count() <= 40)
}
fn is_slug(s: &str) -> bool {
    s.len() == 10 && s.bytes().all(|b| b.is_ascii_alphanumeric())
}
/// A schedule's name-address: its title as its link, beside the slug, which stays its id.
fn is_alias(s: &str) -> bool {
    (1..=40).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}
/// The loggable form of a page's text: short, one line, and any schedule's code or name-address in a path blanked.
fn scrub(s: &str, max: usize) -> String {
    let mut s: String = s.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    for at in ["/s/", "/api/schedules/"] {
        let mut parts = s.split(at);
        let mut out = parts.next().unwrap_or("").to_string();
        for p in parts {
            let rest = p.trim_start_matches(|c: char| c.is_ascii_alphanumeric() || c == '-');
            out += at;
            out += if rest.len() < p.len() { "~" } else { "" };
            out += rest;
        }
        s = out;
    }
    s.chars().take(max).collect()
}

/// A person's row: one bit per day for yes and one for no; a day in neither is tentative.
struct Row {
    name: String,
    mask: i64,
    no: i64,
    tok: Option<String>,
}
impl Row {
    fn new(o: &Map<String, Value>, days: i64) -> Result<Self, Fail> {
        let bits = |v: Option<&Value>| v.and_then(Value::as_i64).filter(|m| (0..1 << days).contains(m));
        let (name, mask) = (o.get("name").and_then(Value::as_str).and_then(clean_name), bits(o.get("mask")));
        match (name, mask, bits(Some(o.get("no").unwrap_or(&json!(0))))) {
            (Some(name), Some(mask), Some(no)) if mask & no == 0 => Ok(Row { name, mask, no, tok: text(o, "tok") }),
            _ => Err(bad("bad row")),
        }
    }
    /// Saves the row and gives its (id, token). A page sends a token of its own, so a retry after a lost answer finds the row
    /// it already made here instead of making another. An older page sends none and gets a random one.
    fn save(&self, tx: &Transaction, slug: &str) -> Result<(i64, String, bool), Fail> {
        let ours = |t: &&String| (32..=64).contains(&t.len()) && t.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_".contains(&b));
        let tok = match self.tok.as_ref().filter(ours) {
            Some(t) => t.clone(),
            None => tx.query_row("SELECT lower(hex(randomblob(24)))", [], |r| r.get(0))?,
        };
        let had: Option<i64> =
            tx.query_row("SELECT id FROM people WHERE slug=? AND tok=?", (slug, sha(tok.as_bytes())), |r| r.get(0)).optional()?;
        if let Some(id) = had {
            self.update(tx, id)?;
            return Ok((id, tok, false));
        }
        tx.execute(
            "INSERT INTO people(slug,name,mask,nomask,tok,created,updated) VALUES(?1,?2,?3,?4,?5,?6,?6)",
            params![slug, self.name, self.mask, self.no, sha(tok.as_bytes()), now()],
        )?;
        Ok((tx.last_insert_rowid(), tok, true))
    }
    fn update(&self, tx: &Transaction, id: i64) -> rusqlite::Result<usize> {
        tx.execute("UPDATE people SET name=?, mask=?, nomask=?, updated=? WHERE id=?", params![self.name, self.mask, self.no, now(), id])
    }
}
fn text(o: &Map<String, Value>, k: &str) -> Option<String> {
    o.get(k)?.as_str().map(String::from)
}

// --- the database -------------------------------------------------------

/// Deletes what has run out, names and days with it.
fn expire(con: &Connection) -> rusqlite::Result<()> {
    let tx = Transaction::new_unchecked(con, Immediate)?; // dropped on an error, which undoes it: left open, it would block every later save
    tx.execute_batch(&format!("DELETE FROM schedules WHERE NOT {LIVE}; DELETE FROM people WHERE slug NOT IN (SELECT slug FROM schedules);"))?;
    tx.commit()
}
/// A schedule whose maker left goes to its next row, the earliest joined; to no one while it's empty.
fn hand_over(con: &Connection, slug: &str) -> rusqlite::Result<usize> {
    con.execute(
        "UPDATE schedules SET maker = (SELECT MIN(id) FROM people p WHERE p.slug = schedules.slug) \
         WHERE slug=? AND (maker IS NULL OR maker NOT IN (SELECT id FROM people))",
        [slug],
    )
}
/// Whether another schedule has this address, as its own name-address or as its code.
fn taken(tx: &Transaction, name: &str, but: &str) -> rusqlite::Result<bool> {
    tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM schedules WHERE slug<>?2 AND (alias=?1 COLLATE NOCASE OR slug=?1 COLLATE NOCASE))",
        (name, but),
        |r| r.get(0),
    )
}
/// The schedule's length, if this token owns the row.
fn owned(tx: &Transaction, slug: &str, id: i64, tok: &str) -> Result<i64, Fail> {
    let sql = format!("SELECT p.tok, s.days FROM people p JOIN schedules s USING(slug) WHERE p.id=? AND p.slug=? AND {LIVE}");
    let (hash, days): (String, i64) = tx.query_row(&sql, (id, slug), |r| Ok((r.get(0)?, r.get(1)?))).optional()?.ok_or(GONE)?;
    if hash == tok { Ok(days) } else { Err(Fail(StatusCode::FORBIDDEN, "not yours")) }
}
/// The maker's row is the one made with the schedule, or the next one once it left.
fn maker(tx: &Transaction, slug: &str, tok: &str) -> Result<(), Fail> {
    let sql = format!("SELECT p.tok FROM schedules s LEFT JOIN people p ON p.id = s.maker WHERE s.slug=? AND {LIVE}");
    let hash: Option<String> = tx.query_row(&sql, [slug], |r| r.get(0)).optional()?.ok_or(GONE)?;
    if hash.as_deref() == Some(tok) { Ok(()) } else { Err(Fail(StatusCode::FORBIDDEN, "not the maker")) }
}
/// Anyone who has its link, in it or not: whether they are its maker, and whether it has a name-address now.
fn member(tx: &Transaction, slug: &str, tok: &str) -> Result<(bool, bool), Fail> {
    let sql = format!("SELECT s.maker, s.alias IS NOT NULL, (SELECT id FROM people WHERE slug=s.slug AND tok=?2) \
                       FROM schedules s WHERE s.slug=?1 AND {LIVE}");
    let (boss, named, me): (Option<i64>, bool, Option<i64>) =
        tx.query_row(&sql, (slug, tok), |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).optional()?.ok_or(GONE)?;
    Ok((me.is_some() && boss == me, named))
}

impl App {
    fn open(dir: PathBuf, proxy: bool, qa: bool) -> Result<Arc<Self>, Box<dyn std::error::Error>> {
        fs::create_dir_all(&dir)?;
        let con = Connection::open(dir.join("free.db"))?;
        con.busy_timeout(Duration::from_secs(10))?;
        con.execute_batch(SCHEMA)?;
        expire(&con)?;
        let mut files = HashMap::new();
        let mut add = |path, kind, body: Bytes| files.insert(path, File { kind, tag: format!("\"{}\"", &sha(&body)[..16]), body });
        for &(path, kind, body) in SITE {
            add(path, kind, Bytes::from_static(body));
        }
        if qa {
            let test = |f| fs::read(format!("{}/../test/{f}", env!("CARGO_MANIFEST_DIR"))).map(Bytes::from);
            add("/qa", "text/html; charset=utf-8", test("qa.html")?);
            add("/qa.js", "text/javascript", test("qa.js")?);
        }
        let db = Mutex::new(Db { con, tidied: Instant::now() });
        let news = broadcast::channel(256).0;
        Ok(Arc::new(App { db, hits: Mutex::default(), files, dir, commit: commit(), proxy, qa, news }))
    }

    fn router(self: Arc<Self>) -> Router {
        Router::new()
            .route("/health", get(health))
            .route("/.well-known/apple-app-site-association", get(|| async { ([(CONTENT_TYPE, "application/json")], APPLE) }))
            .route("/api/log", post(page_error))
            .route("/api/schedules", post(create))
            .route("/api/schedules/{slug}", get(read).put(settings).delete(destroy))
            .route("/api/schedules/{slug}/rows", post(join))
            .route("/api/schedules/{slug}/rows/{id}", put(edit).delete(leave))
            .route("/api/schedules/{slug}/live/{me}", get(live))
            .route("/api/{*rest}", get(|| async { GONE }))
            .fallback(file)
            .layer(from_fn_with_state(self.clone(), guard))
            .with_state(self)
    }

    /// Runs on a thread of its own, one at a time: SQLite has one writer, and a query takes well under a millisecond.
    async fn db<T: Send + 'static>(self: Arc<Self>, f: impl FnOnce(&mut Db) -> Result<T, Fail> + Send + 'static) -> Result<T, Fail> {
        tokio::task::spawn_blocking(move || f(&mut self.db.lock().unwrap_or_else(PoisonError::into_inner))).await?
    }
    /// All or nothing, answered only once it is on disk. What has run out goes first: once a minute, or always when an address
    /// is about to be claimed, since a schedule that has run out gives its own up.
    async fn write<T: Send + 'static>(
        self: Arc<Self>,
        claims: bool,
        f: impl FnOnce(&Transaction) -> Result<T, Fail> + Send + 'static,
    ) -> Result<T, Fail> {
        self.db(move |db| {
            if claims || db.tidied.elapsed() > Duration::from_secs(60) {
                expire(&db.con)?;
                db.tidied = Instant::now();
            }
            let tx = db.con.transaction_with_behavior(Immediate)?;
            let out = f(&tx)?;
            tx.commit()?;
            Ok(out)
        })
        .await
    }

    fn allow(&self, limit: Limit, ip: IpAddr) -> bool {
        // One subscriber or server usually holds a whole IPv6 /64, so that counts as one.
        let ip = match ip.to_canonical() {
            IpAddr::V6(a) => IpAddr::V6(Ipv6Addr::from_bits(a.to_bits() >> 64 << 64)),
            v4 => v4,
        };
        let window = |l| Duration::from_secs(if l == Limit::Log { 600 } else { 60 });
        let mut hits = self.hits.lock().unwrap_or_else(PoisonError::into_inner);
        if hits.len() > 20_000 {
            hits.retain(|(l, _), (since, _)| since.elapsed() < window(*l));
            if hits.len() > 20_000 {
                hits.clear(); // a flood of addresses: bound the memory, and never turn a newcomer away for it
            }
        }
        let hit = hits.entry((limit, ip)).or_insert((Instant::now(), 0));
        if hit.0.elapsed() >= window(limit) {
            *hit = (Instant::now(), 0);
        }
        hit.1 += 1;
        hit.1 <= limit as u32
    }
}

// --- every request ------------------------------------------------------

/// Refuses other sites and floods, and puts the security headers on every answer.
async fn guard(State(app): State<Arc<App>>, ConnectInfo(peer): ConnectInfo<SocketAddr>, req: Request, next: Next) -> Response {
    let (https, ours, elsewhere, ip, limit, wrote) = {
        let h = |k: &str| req.headers().get(k).and_then(|v| v.to_str().ok());
        // A change to a schedule, and the page that sent it (the Page header, its own random id), for the pages listening to it.
        let page = h("page").filter(|p| p.len() <= 16 && p.bytes().all(|b| b.is_ascii_alphanumeric())).unwrap_or("");
        let wrote = matches!(*req.method(), Method::POST | Method::PUT | Method::DELETE)
            .then(|| req.uri().path().strip_prefix("/api/schedules/"))
            .flatten()
            .map(|p| (p.split('/').next().unwrap_or("").to_string(), page.to_string()));
        let ours = APPS.into_iter().find(|a| h("origin") == Some(a));
        let limit = match (req.method(), req.uri().path()) {
            (_, p) if !p.starts_with("/api/") => None,
            (&Method::GET | &Method::HEAD, _) => Some(Limit::Read),
            (_, "/api/log") => Some(Limit::Log),
            (_, "/api/schedules") => Some(Limit::Create),
            _ => Some(Limit::Row),
        };
        (
            app.proxy && h("x-forwarded-proto") == Some("https"),
            ours,
            ours.is_none() && h("sec-fetch-site") == Some("cross-site"),
            h("x-real-ip").filter(|_| app.proxy).and_then(|ip| ip.parse().ok()).unwrap_or(peer.ip()),
            limit,
            wrote,
        )
    };
    let mut res = match limit {
        Some(_) if req.method() == Method::OPTIONS && ours.is_some() => StatusCode::NO_CONTENT.into_response(),
        Some(l) if elsewhere && l != Limit::Read => Fail(StatusCode::FORBIDDEN, "cross-site").into_response(),
        Some(l) if !app.allow(l, ip) => Fail(StatusCode::TOO_MANY_REQUESTS, "slow down").into_response(),
        _ => next.run(req).await,
    };
    if let Some(news) = wrote.filter(|_| res.status().is_success()) {
        let _ = app.news.send(news); // no one listening is fine
    }
    let mut set = |k: HeaderName, v| res.headers_mut().insert(k, HeaderValue::from_static(v));
    set(X_CONTENT_TYPE_OPTIONS, "nosniff");
    set(REFERRER_POLICY, "no-referrer");
    set(X_FRAME_OPTIONS, if app.qa { "SAMEORIGIN" } else { "DENY" });
    set(HeaderName::from_static("permissions-policy"), "camera=(), microphone=(), geolocation=()");
    if https {
        set(STRICT_TRANSPORT_SECURITY, "max-age=15552000");
    }
    if let (Some(origin), Some(_)) = (ours, limit) {
        set(ACCESS_CONTROL_ALLOW_ORIGIN, origin);
        set(ACCESS_CONTROL_ALLOW_METHODS, "GET, POST, PUT, DELETE");
        set(ACCESS_CONTROL_ALLOW_HEADERS, "content-type, edit-token, page");
        set(ACCESS_CONTROL_MAX_AGE, "86400");
    }
    res
}

/// A JSON object of at most MAX_BODY. JSON only: a page elsewhere can't send that without asking first.
struct Input(Map<String, Value>);
impl<S: Sync> FromRequest<S> for Input {
    type Rejection = Fail;
    async fn from_request(req: Request, _: &S) -> Result<Self, Fail> {
        if !req.headers().get(CONTENT_TYPE).is_some_and(|t| t.as_bytes().starts_with(b"application/json")) {
            return Err(Fail(StatusCode::UNSUPPORTED_MEDIA_TYPE, "json only"));
        }
        const BIG: Fail = Fail(StatusCode::PAYLOAD_TOO_LARGE, "too large");
        let body: Body = req.into_body();
        if body.size_hint().lower() > MAX_BODY as u64 {
            return Err(BIG);
        }
        let read = tokio::time::timeout(Duration::from_secs(10), to_bytes(body, MAX_BODY)).await;
        let bytes = read.map_err(|_| Fail(StatusCode::REQUEST_TIMEOUT, "too slow"))?.map_err(|_| BIG)?;
        serde_json::from_slice(&bytes).map(Input).map_err(|_| bad("bad json"))
    }
}
/// The Edit-Token header, as it is stored.
fn token(h: &HeaderMap) -> String {
    sha(h.get("edit-token").map_or(b"", |v| v.as_bytes()))
}

// --- the page -----------------------------------------------------------

async fn file(State(app): State<Arc<App>>, req: Request) -> Response {
    let path = req.uri().path();
    let page = path == "/" || path == "/palette" || path.strip_prefix("/s/").is_some_and(is_alias);
    let name = if page { "/index.html" } else if path == "/privacy" { "/privacy.html" } else { path };
    let Some(f) = app.files.get(name) else {
        return (StatusCode::NOT_FOUND, "Not found").into_response();
    };
    if !matches!(*req.method(), Method::GET | Method::HEAD) {
        return StatusCode::METHOD_NOT_ALLOWED.into_response();
    }
    let csp = format!("{CSP}{}", if app.qa { "'self'" } else { "'none'" });
    let head = [(CONTENT_TYPE, f.kind), (CACHE_CONTROL, "no-cache"), (ETAG, &f.tag), (CONTENT_SECURITY_POLICY, &csp)];
    // The tag is the content's own, so a browser is sent a file again exactly when it differs. The edge may weaken it (W/"...").
    let same = req.headers().get(IF_NONE_MATCH).and_then(|t| t.to_str().ok()).is_some_and(|t| t.contains(&f.tag));
    if same { (StatusCode::NOT_MODIFIED, head).into_response() } else { (head, f.body.clone()).into_response() }
}

/// Fixed public fields only. 503 when the data directory is not writable, so a broken deploy never replaces a working one.
async fn health(State(app): State<Arc<App>>) -> Response {
    let (dir, commit) = (app.dir.clone(), app.commit.clone());
    let free = app.db(move |db| {
        fs::write(dir.join(".health"), "ok")?;
        db.con.query_row("SELECT COUNT(*) FROM schedules", [], |_| Ok(()))?;
        Ok(fs4::available_space(&dir)? / 1_000_000)
    });
    match free.await {
        Ok(mb) => {
            let warnings: &[&str] = if mb < 100 { &["disk low"] } else { &[] };
            reply(StatusCode::OK, json!({ "ok": true, "commit": commit, "disk_free_mb": mb, "warnings": warnings }))
        }
        Err(_) => reply(StatusCode::SERVICE_UNAVAILABLE, json!({ "ok": false, "commit": commit })),
    }
}

/// A page's own error (site/report.js), logged as one line of fixed fields; nothing is stored.
async fn page_error(Input(o): Input) -> Response {
    let line: Map<_, _> = [("kind", 24), ("msg", 300), ("at", 200), ("app", 5)]
        .into_iter()
        .filter_map(|(k, max)| match o.get(k)? {
            Value::String(s) => Some((k.into(), scrub(s, max).into())),
            v @ (Value::Bool(_) | Value::Number(_)) => Some((k.into(), scrub(&v.to_string(), max).into())),
            _ => None,
        })
        .collect();
    log("WARNING", &format!("page error {}", Value::Object(line)));
    reply(StatusCode::OK, json!({}))
}

// --- schedules ----------------------------------------------------------

/// Reads a schedule by its code or its name-address, in any case.
async fn read(State(app): State<Arc<App>>, Path(at): Path<String>) -> Answer {
    app.db(move |db| {
        let sql = format!(
            "SELECT slug, start, days, fuse, doom, title, alias, maker, {LIVE} FROM schedules \
             WHERE slug=?1 OR alias=?1 COLLATE NOCASE ORDER BY slug=?1 DESC LIMIT 1"
        );
        let found = db.con.query_row(&sql, [&at], |r| {
            let doom: Option<i64> = r.get(4)?;
            // left: seconds until it self-destructs, so a page's clock being off doesn't matter
            let s = json!({ "slug": r.get::<_, String>(0)?, "start": r.get::<_, String>(1)?, "days": r.get::<_, i64>(2)?,
                "fuse": r.get::<_, Option<i64>>(3)?.unwrap_or(0), "left": doom.map(|d| d - now()),
                "title": r.get::<_, Option<String>>(5)?.unwrap_or_default(), "alias": r.get::<_, Option<String>>(6)?,
                "maker": r.get::<_, Option<i64>>(7)? });
            Ok((s, r.get::<_, String>(0)?, r.get::<_, bool>(8)?))
        });
        let (mut s, slug, live) = found.optional()?.ok_or(GONE)?;
        if !live {
            expire(&db.con)?; // before the answer, so whoever asks next finds it gone from disk too
            return Err(GONE);
        }
        let rows = db
            .con
            .prepare_cached("SELECT id, name, mask, nomask FROM people WHERE slug=? ORDER BY id")?
            .query_map([slug], |r| {
                Ok(json!({ "id": r.get::<_, i64>(0)?, "name": r.get::<_, String>(1)?, "mask": r.get::<_, i64>(2)?, "no": r.get::<_, i64>(3)? }))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        s["rows"] = rows.into();
        Ok(reply(StatusCode::OK, s))
    })
    .await
}

async fn create(State(app): State<Arc<App>>, Input(o): Input) -> Answer {
    // Every schedule is kept as 28 days; pages from before that may still send 7 or 14.
    let days = o.get("days").and_then(Value::as_i64).filter(|d| [7, 14, 28].contains(d)).ok_or(bad("bad schedule"))?;
    let start = text(&o, "start").ok_or(bad("bad schedule"))?;
    let slug = text(&o, "slug").filter(|s| is_slug(s)).ok_or(bad("bad slug"))?;
    let row = Row::new(&o, days)?;
    app.write(true, move |tx| {
        // A real date, and at most two days off UTC's: the creator's own date is at most one.
        let near = "SELECT date(?1) IS ?1 AND abs(julianday(?1) - julianday(date('now'))) <= 2";
        if !tx.query_row(near, [&start], |r| r.get::<_, Option<bool>>(0))?.unwrap_or(false) {
            return Err(bad("bad schedule"));
        }
        let mine: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM people WHERE slug=? AND tok=?)",
            (&slug, sha(row.tok.as_deref().unwrap_or("").as_bytes())),
            |r| r.get(0),
        )?;
        if !mine {
            if tx.query_row("SELECT COUNT(*) FROM schedules", [], |r| r.get::<_, i64>(0))? >= MAX_SCHEDULES {
                return Err(Fail(StatusCode::SERVICE_UNAVAILABLE, "full"));
            }
            if taken(tx, &slug, "")? {
                return Err(Fail(StatusCode::CONFLICT, "taken"));
            }
            tx.execute("INSERT INTO schedules(slug,start,days,created) VALUES(?,?,28,?)", (&slug, &start, now()))?;
        }
        let (id, tok, _) = row.save(tx, &slug)?;
        hand_over(tx, &slug)?;
        Ok(reply(StatusCode::CREATED, json!({ "slug": slug, "id": id, "tok": tok })))
    })
    .await
}

async fn join(State(app): State<Arc<App>>, Path(slug): Path<String>, Input(o): Input) -> Answer {
    app.write(false, move |tx| {
        let sql = format!("SELECT days, (SELECT COUNT(*) FROM people p WHERE p.slug = s.slug) FROM schedules s WHERE slug=? AND {LIVE}");
        let (days, people): (i64, i64) = tx.query_row(&sql, [&slug], |r| Ok((r.get(0)?, r.get(1)?))).optional()?.ok_or(GONE)?;
        let (id, tok, new) = Row::new(&o, days)?.save(tx, &slug)?;
        if new && people >= MAX_PEOPLE {
            return Err(Fail(StatusCode::CONFLICT, "full")); // undoes the row
        }
        hand_over(tx, &slug)?; // joining a schedule everyone has left makes you its maker
        Ok(reply(StatusCode::CREATED, json!({ "id": id, "tok": tok })))
    })
    .await
}

async fn edit(State(app): State<Arc<App>>, Path((slug, id)): Path<(String, i64)>, h: HeaderMap, Input(o): Input) -> Answer {
    app.write(false, move |tx| {
        Row::new(&o, owned(tx, &slug, id, &token(&h))?)?.update(tx, id)?;
        Ok(reply(StatusCode::OK, json!({ "ok": true })))
    })
    .await
}

async fn leave(State(app): State<Arc<App>>, Path((slug, id)): Path<(String, i64)>, h: HeaderMap) -> Answer {
    app.write(false, move |tx| {
        owned(tx, &slug, id, &token(&h))?;
        tx.execute("DELETE FROM people WHERE id=?", [id])?;
        hand_over(tx, &slug)?;
        Ok(reply(StatusCode::OK, json!({ "ok": true })))
    })
    .await
}

/// While a page shows a schedule it listens here, and hears "changed" whenever anyone else changes it (a day, a name, the title,
/// the candle; never what): the page then reads it again, as usual. `me` is the page's own random id, which it also sends with
/// its changes, so it doesn't hear its own. An event stream, not polling: nothing is asked for until something has changed.
async fn live(State(app): State<Arc<App>>, Path((slug, me)): Path<(String, String)>) -> Answer {
    if !is_slug(&slug) {
        return Err(GONE);
    }
    if app.news.receiver_count() >= MAX_LISTENERS {
        return Err(Fail(StatusCode::SERVICE_UNAVAILABLE, "busy")); // the page still reloads it whenever it is opened or comes back
    }
    let changes = futures_util::stream::unfold((app.news.subscribe(), slug, me), |(mut news, slug, me)| async move {
        loop {
            match news.recv().await {
                Ok((s, from)) if s == slug && from != me => break,
                Err(RecvError::Lagged(_)) => break, // missed some, maybe this one's: look again anyway
                Err(RecvError::Closed) => return None,
                Ok(_) => {}
            }
        }
        Some((Ok::<_, Infallible>(Event::default().data("changed")), (news, slug, me)))
    });
    // The keep-alive is a comment every 15 s on the open stream, so no proxy on the way drops it as idle; nobody asks anything.
    Ok(Sse::new(changes).keep_alive(KeepAlive::default()).into_response())
}

/// The maker changes any of: its self-destruct (fuse), its title, its name-address (alias, null for none). Anyone else with
/// its link, in it or not, changes its title, and its name-address only while it has one, so the link follows their title
/// (the maker turns it on).
async fn settings(State(app): State<Arc<App>>, Path(slug): Path<String>, h: HeaderMap, Input(o): Input) -> Answer {
    let fuse = o.get("fuse").map(|f| f.as_i64().filter(|f| FUSES.contains(f)).ok_or(bad("bad fuse"))).transpose()?;
    let title = o.get("title").map(|t| t.as_str().and_then(clean_title).ok_or(bad("bad title"))).transpose()?;
    let alias = match o.get("alias") {
        None => None,
        Some(Value::Null) => Some(None),
        Some(a) => Some(Some(a.as_str().filter(|a| is_alias(a)).ok_or(bad("bad alias"))?.to_string())),
    };
    if fuse.is_none() && title.is_none() && alias.is_none() {
        return Err(bad("nothing to change"));
    }
    app.write(matches!(alias, Some(Some(_))), move |tx| {
        let (boss, named) = member(tx, &slug, &token(&h))?;
        if !boss && (fuse.is_some() || alias.is_some() && !named) {
            return Err(Fail(StatusCode::FORBIDDEN, "not the maker"));
        }
        let mut out = json!({});
        if let Some(f) = fuse {
            let lit = Some(f).filter(|f| *f > 0);
            tx.execute("UPDATE schedules SET fuse=?, doom=? WHERE slug=?", (lit, lit.map(|f| now() + f), &slug))?;
            out["left"] = json!(lit);
        }
        if let Some(t) = title {
            tx.execute("UPDATE schedules SET title=? WHERE slug=?", (Some(t).filter(|t| !t.is_empty()), &slug))?;
        }
        if let Some(a) = alias {
            if a.as_deref().map_or(Ok(false), |a| taken(tx, a, &slug))? {
                return Err(Fail(StatusCode::CONFLICT, "taken"));
            }
            tx.execute("UPDATE schedules SET alias=? WHERE slug=?", (&a, &slug))?;
            out["alias"] = json!(a);
        }
        Ok(reply(StatusCode::OK, out))
    })
    .await
}

/// The maker deletes the schedule now, every row with it (the candle's firecracker).
async fn destroy(State(app): State<Arc<App>>, Path(slug): Path<String>, h: HeaderMap) -> Answer {
    app.write(false, move |tx| {
        maker(tx, &slug, &token(&h))?;
        tx.execute("DELETE FROM people WHERE slug=?", [&slug])?;
        tx.execute("DELETE FROM schedules WHERE slug=?", [&slug])?;
        Ok(reply(StatusCode::OK, json!({ "ok": true })))
    })
    .await
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let on = |k| env::var(k).is_ok_and(|v| v == "1");
    let var = |k, or: &str| env::var(k).ok().filter(|v| !v.is_empty()).unwrap_or(or.into());
    let app = App::open(var("DATA_DIR", env!("CARGO_MANIFEST_DIR")).into(), on("TRUST_PROXY"), on("QA"))?;
    let port = var("PORT", "8000");
    let listener = tokio::net::TcpListener::bind(format!("{}:{port}", var("HOST", "127.0.0.1"))).await?;
    println!("Free This Month on http://localhost:{port}"); // test/qa.py waits for this line
    let serve = axum::serve(listener, app.router().into_make_service_with_connect_info::<SocketAddr>());
    #[cfg(unix)] // a deploy's stop signal: as process 1 in the image it would otherwise be ignored. A save under way still finishes.
    {
        let mut stop = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())?;
        tokio::select! { r = serve => r?, _ = stop.recv() => {} }
    }
    #[cfg(not(unix))]
    serve.await?;
    Ok(())
}
