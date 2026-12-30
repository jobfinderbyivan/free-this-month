use super::*;
use axum::extract::connect_info::MockConnectInfo;
use tower::ServiceExt;

/// A server on a database of its own, and the hand to call it with.
struct T(Arc<App>);
type Head<'a> = &'a [(&'a str, &'a str)];
const TOK: &str = "tttttttttttttttttttttttttttttttt";

impl T {
    fn new() -> Self {
        Self::at(&fresh())
    }
    fn at(dir: &std::path::Path) -> Self {
        T(App::open(dir.into(), false, false).unwrap())
    }
    async fn raw(&self, method: &str, path: &str, body: &str, head: Head<'_>) -> (u16, HeaderMap, Bytes) {
        let mut req = Request::builder().method(method).uri(path);
        if !head.iter().any(|(k, _)| *k == "content-type") {
            req = req.header("content-type", "application/json");
        }
        for (k, v) in head {
            req = req.header(*k, *v);
        }
        let app = self.0.clone().router().layer(MockConnectInfo(SocketAddr::from(([127, 0, 0, 1], 1))));
        let res = app.oneshot(req.body(Body::from(body.to_string())).unwrap()).await.unwrap();
        let (code, head) = (res.status().as_u16(), res.headers().clone());
        (code, head, to_bytes(res.into_body(), 1 << 20).await.unwrap())
    }
    async fn call(&self, method: &str, path: &str, body: Value, tok: &str) -> (u16, Value) {
        self.0.hits.lock().unwrap().clear();
        let (code, _, bytes) = self.raw(method, path, &body.to_string(), &[("edit-token", tok)]).await;
        (code, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
    }
    async fn get(&self, path: &str) -> (u16, Value) {
        self.call("GET", path, Value::Null, "").await
    }
    async fn make(&self, slug: &str, tok: &str) -> i64 {
        let (code, v) = self.call("POST", "/api/schedules", new(json!({ "slug": slug, "tok": tok })), "").await;
        assert_eq!((code, &v["tok"]), (201, &json!(tok)), "{v}");
        v["id"].as_i64().unwrap()
    }
    async fn join(&self, slug: &str, name: &str, tok: &str) -> i64 {
        let body = json!({ "name": name, "mask": 1, "tok": tok });
        let (code, v) = self.call("POST", &format!("/api/schedules/{slug}/rows"), body, "").await;
        assert_eq!(code, 201, "{v}");
        v["id"].as_i64().unwrap()
    }
    fn sql(&self, sql: &str) {
        self.0.db.lock().unwrap().con.execute_batch(sql).unwrap();
    }
    fn count(&self, what: &str) -> i64 {
        self.0.db.lock().unwrap().con.query_row(&format!("SELECT COUNT(*) FROM {what}"), [], |r| r.get(0)).unwrap()
    }
}
fn fresh() -> PathBuf {
    static N: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
    let n = N.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let dir = env::temp_dir().join(format!("ftm-test-{}-{n}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    dir
}
fn day(off: i64) -> String {
    let sql = format!("SELECT date('now', '{off} days')");
    Connection::open_in_memory().unwrap().query_row(&sql, [], |r| r.get(0)).unwrap()
}
fn new(over: Value) -> Value {
    let mut v = json!({ "slug": "AbCdE12345", "start": day(0), "days": 28, "name": "Mary", "mask": 5 });
    v.as_object_mut().unwrap().extend(over.as_object().unwrap().clone());
    v
}
fn tok(c: char) -> String {
    c.to_string().repeat(32)
}

#[tokio::test]
async fn create_read_join_edit_leave() {
    let t = T::new();
    let (one, jo) = ("/api/schedules/AbCdE12345", tok('j'));
    let mary = t.make("AbCdE12345", TOK).await;
    let want = json!({ "slug": "AbCdE12345", "start": day(0), "days": 28, "fuse": 0, "left": null, "title": "", "alias": null, "maker": mary,
        "rows": [{ "id": mary, "name": "Mary", "mask": 5, "no": 0 }] });
    assert_eq!(t.get(one).await, (200, want));
    let id = t.join("AbCdE12345", "Jo", &jo).await;
    let row = format!("{one}/rows/{id}");
    let change = json!({ "name": "Joe", "mask": 3, "no": 12 });
    assert_eq!(t.call("PUT", &row, change.clone(), "").await.0, 403);
    assert_eq!(t.call("PUT", &row, change.clone(), TOK).await.0, 403); // someone else's
    assert_eq!(t.call("PUT", &row, change, &jo).await.0, 200);
    assert_eq!(t.get(one).await.1["rows"][1], json!({ "id": id, "name": "Joe", "mask": 3, "no": 12 }));
    assert_eq!(t.count(&format!("people WHERE tok='{jo}'")), 0); // only a hash of the token is kept
    assert_eq!(t.call("DELETE", &row, Value::Null, TOK).await.0, 403);
    assert_eq!(t.call("DELETE", &row, Value::Null, &jo).await.0, 200);
    assert_eq!(t.call("DELETE", &row, Value::Null, &jo).await.0, 404);
    assert_eq!(t.get(one).await.1["rows"].as_array().unwrap().len(), 1);
}

#[tokio::test]
async fn bad_input_is_refused() {
    let t = T::new();
    for over in [
        json!({ "days": 10 }), json!({ "days": true }), json!({ "days": 28.0 }), json!({ "days": "28" }), json!({ "start": day(9) }),
        json!({ "start": day(-3) }), json!({ "start": "soon" }), json!({ "start": "now" }), json!({ "start": 7 }), json!({ "start": "2026-02-30" }),
        json!({ "mask": -1 }), json!({ "mask": true }), json!({ "mask": "5" }), json!({ "mask": 1u64 << 28 }), json!({ "days": 7, "mask": 1 << 7 }),
        json!({ "no": 1 << 28 }), json!({ "no": -1 }), json!({ "no": true }), json!({ "no": null }), json!({ "mask": 5, "no": 4 }),
        json!({ "name": "" }), json!({ "name": "   " }), json!({ "name": "a<b" }), json!({ "name": "x".repeat(25) }), json!({ "name": 7 }),
        json!({ "slug": "short" }), json!({ "slug": "abc/def123" }), json!({ "slug": "ZZZZZZZZZZ\n" }), json!({ "slug": null }),
    ] {
        assert_eq!(t.call("POST", "/api/schedules", new(over.clone()), "").await.0, 400, "{over}");
    }
    assert_eq!(t.count("schedules"), 0);
    assert_eq!(t.call("POST", "/api/schedules", new(json!({ "mask": 1 << 27, "no": 1, "start": day(-2) })), "").await.0, 201);
    let big = format!("{{\"a\":\"{}\"}}", "x".repeat(5000));
    assert_eq!(t.raw("POST", "/api/schedules", &big, &[]).await.0, 413);
    for junk in ["", "[]", "{", "7"] {
        assert_eq!(t.raw("POST", "/api/log", junk, &[]).await.0, 400, "{junk}");
    }
    assert_eq!(t.raw("POST", "/api/schedules", &new(json!({})).to_string(), &[("content-type", "text/plain")]).await.0, 415);
    assert_eq!(t.raw("POST", "/api/log", "{}", &[("sec-fetch-site", "cross-site")]).await.0, 403);
    assert_eq!(t.get("/api/schedules/AAAAAAAAAA").await, (404, json!({ "error": "not found" })));
    assert_eq!(t.call("POST", "/api/schedules/AAAAAAAAAA/rows", json!({ "name": "Jo", "mask": 1 }), "").await.0, 404);
}

#[test]
fn names_are_cleaned_as_the_page_does() {
    assert_eq!(clean_name("  Mary \t  Ann ").unwrap(), "Mary Ann");
    assert_eq!(clean_name("Ｍａｒｙ").unwrap(), "Mary");
    assert_eq!(clean_name("José Д あ x_9 #1!").unwrap(), "José Д あ x_9 #1!");
    assert_eq!(clean_name(&"a b ".repeat(12)).unwrap(), "a b ".repeat(12).trim()); // spaces don't count toward 24
    assert_eq!(clean_name("คำ").unwrap(), "คำ".nfkc().collect::<String>()); // a letter NFKC splits into a letter and a mark
    for no in ["ab".repeat(13).as_str(), "\u{301}", "a\u{0}b", "½", "Ⅳ<", "〇"] {
        assert_eq!(clean_name(no), None, "{no:?}");
    }
    assert_eq!(clean_title("").unwrap(), "");
    assert!(clean_title(&"x".repeat(40)).is_some() && clean_title(&"x".repeat(41)).is_none());
}

#[tokio::test]
async fn a_retry_finds_the_row_it_made() {
    let t = T::new();
    let (all, one) = ("/api/schedules", "/api/schedules/AbCdE12345");
    let id = t.make("AbCdE12345", TOK).await;
    let (code, again) = t.call("POST", all, new(json!({ "tok": TOK, "mask": 3 })), "").await; // the first answer was lost
    assert_eq!((code, &again["id"]), (201, &json!(id)));
    assert_eq!(t.call("POST", all, new(json!({ "tok": tok('u') })), "").await.0, 409); // someone else's: taken
    assert_eq!(t.call("POST", all, new(json!({})), "").await.0, 409);
    assert_eq!(t.join("AbCdE12345", "B", &tok('j')).await, t.join("AbCdE12345", "C", &tok('j')).await);
    let rows = t.get(one).await.1["rows"].clone();
    assert_eq!((rows.as_array().unwrap().len(), &rows[0]["mask"], &rows[1]["name"]), (2, &json!(3), &json!("C")));
    let made = t.call("POST", &format!("{one}/rows"), json!({ "name": "D", "mask": 1, "tok": "short" }), "").await.1;
    assert_eq!(made["tok"].as_str().unwrap().len(), 48); // not a token: it gets a random one, and that works
    let row = format!("{one}/rows/{}", made["id"]);
    assert_eq!(t.call("DELETE", &row, Value::Null, made["tok"].as_str().unwrap()).await.0, 200);
}

#[tokio::test]
async fn a_schedule_holds_one_person_per_wheel_name() {
    let js = include_str!("../../site/app.js");
    let names = js.split_once("const NAMES = [").unwrap().1.split_once("];").unwrap().0;
    let names: std::collections::HashSet<_> = names.split('\'').skip(1).step_by(2).collect();
    assert_eq!(names.len() as i64, MAX_PEOPLE);
    let t = T::new();
    t.make("AbCdE12345", TOK).await;
    for i in 1..MAX_PEOPLE {
        t.join("AbCdE12345", "B", &format!("{i:032}")).await;
    }
    let body = |tok: &str| json!({ "name": "C", "mask": 1, "tok": tok });
    assert_eq!(t.call("POST", "/api/schedules/AbCdE12345/rows", body(&tok('z')), "").await, (409, json!({ "error": "full" })));
    assert_eq!(t.count("people"), MAX_PEOPLE);
    assert_eq!(t.call("POST", "/api/schedules/AbCdE12345/rows", body(&format!("{:032}", 1)), "").await.0, 201); // a retry still lands
}

#[tokio::test]
async fn the_makers_settings() {
    let t = T::new();
    let (one, b) = ("/api/schedules/AbCdE12345", tok('b'));
    t.make("AbCdE12345", TOK).await;
    t.join("AbCdE12345", "B", &b).await;
    assert_eq!(t.call("PUT", one, json!({ "fuse": 59 }), &b).await.0, 403); // only the maker
    assert_eq!(t.call("PUT", one, json!({ "title": "Trip" }), &b).await, (200, json!({}))); // anyone in it retitles it
    assert_eq!(t.call("PUT", one, json!({ "title": "Trip", "alias": "Trip" }), &b).await.0, 403); // but the link becomes it by the maker
    assert_eq!(t.call("PUT", one, json!({ "alias": null }), &b).await.0, 403);
    for z in [tok('z'), String::new()] { // not in it, or no token at all: anyone with the link retitles it, and only that
        assert_eq!(t.call("PUT", one, json!({ "title": "Mine" }), &z).await, (200, json!({})));
        assert_eq!(t.call("PUT", one, json!({ "fuse": 59 }), &z).await.0, 403);
        assert_eq!(t.call("PUT", one, json!({ "alias": "Mine" }), &z).await.0, 403);
    }
    assert_eq!(t.call("PUT", one, json!({ "title": "Trip" }), &b).await.0, 200);
    assert_eq!(t.get(one).await.1["title"], "Trip");
    for junk in [json!({ "fuse": 60 }), json!({ "fuse": 59.0 }), json!({ "title": "x".repeat(41) }), json!({ "title": null }),
        json!({ "alias": "Team Dinner" }), json!({ "alias": "Team\n" }), json!({ "alias": "" }), json!({})] {
        assert_eq!(t.call("PUT", one, junk.clone(), TOK).await.0, 400, "{junk}");
    }
    assert_eq!(t.call("PUT", one, json!({ "fuse": 86400 }), TOK).await, (200, json!({ "left": 86400 })));
    let left = t.get(one).await.1["left"].as_i64().unwrap();
    assert!((86398..=86400).contains(&left));
    assert_eq!(t.call("PUT", one, json!({ "fuse": 0 }), TOK).await, (200, json!({ "left": null })));
    assert_eq!(t.call("PUT", one, json!({ "title": "  Team   Dinner " }), TOK).await, (200, json!({})));
    assert_eq!(t.call("PUT", one, json!({ "alias": "Team-Dinner" }), TOK).await, (200, json!({ "alias": "Team-Dinner" })));
    let got = t.get("/api/schedules/team-dinner").await.1; // read by name-address, in any case
    assert_eq!((&got["slug"], &got["title"], &got["left"]), (&json!("AbCdE12345"), &json!("Team Dinner"), &Value::Null));
    let lunch = json!({ "title": "Team Lunch", "alias": "Team-Lunch" }); // once it's on, the link follows anyone's title
    assert_eq!(t.call("PUT", one, lunch, &b).await, (200, json!({ "alias": "Team-Lunch" })));
    assert_eq!(t.call("PUT", one, json!({ "title": "Team Dinner", "alias": "Team-Dinner" }), &b).await.0, 200);
    t.make("Second1234", &b).await;
    for alias in ["TEAM-DINNER", "abcde12345"] {
        assert_eq!(t.call("PUT", "/api/schedules/Second1234", json!({ "alias": alias }), &b).await.0, 409, "{alias}");
    }
    t.sql("UPDATE schedules SET fuse=59, doom=1 WHERE slug='AbCdE12345'"); // run out: it gives its name-address up
    assert_eq!(t.call("PUT", "/api/schedules/Second1234", json!({ "alias": "team-dinner" }), &b).await.0, 200);
    assert_eq!(t.call("PUT", "/api/schedules/Second1234", json!({ "alias": null, "title": "" }), &b).await, (200, json!({ "alias": null })));
    assert_eq!(t.get("/api/schedules/team-dinner").await.0, 404);
}

#[tokio::test]
async fn the_maker_passes_to_the_next_row() {
    let t = T::new();
    let one = "/api/schedules/AbCdE12345";
    let ids = [t.make("AbCdE12345", TOK).await, t.join("AbCdE12345", "B", &tok('b')).await, t.join("AbCdE12345", "C", &tok('c')).await];
    let leave = async |i: usize, tok: &str| assert_eq!(t.call("DELETE", &format!("{one}/rows/{}", ids[i]), Value::Null, tok).await.0, 200);
    leave(1, &tok('b')).await; // not the maker: nothing moves
    assert_eq!(t.get(one).await.1["maker"], ids[0]);
    leave(0, TOK).await;
    assert_eq!(t.get(one).await.1["maker"], ids[2]);
    assert_eq!(t.call("PUT", one, json!({ "fuse": 59 }), TOK).await.0, 403);
    leave(2, &tok('c')).await;
    assert_eq!(t.get(one).await.1["maker"], Value::Null);
    let next = t.join("AbCdE12345", "D", &tok('d')).await;
    assert_eq!(t.get(one).await.1["maker"], next);
    assert_eq!(t.call("DELETE", one, Value::Null, TOK).await.0, 403);
    assert_eq!(t.call("DELETE", one, Value::Null, &tok('d')).await, (200, json!({ "ok": true })));
    assert_eq!((t.get(one).await.0, t.count("people")), (404, 0));
}

#[tokio::test]
async fn what_has_run_out_is_deleted() {
    let t = T::new();
    for slug in ["Burnt12345", "Past123456", "Alive12345"] {
        t.make(slug, TOK).await;
    }
    t.sql("UPDATE schedules SET fuse=59, doom=unixepoch()-1 WHERE slug='Burnt12345'");
    assert_eq!(t.get("/api/schedules/Burnt12345").await.0, 404);
    assert_eq!((t.count("schedules"), t.count("people")), (2, 2)); // deleted, not just hidden
    t.sql("UPDATE schedules SET start=date('now', '-57 days') WHERE slug='Past123456'"); // 30 days after the last day: its last
    assert_eq!(t.get("/api/schedules/Past123456").await.0, 200);
    t.sql("UPDATE schedules SET start=date('now', '-58 days') WHERE slug='Past123456'");
    assert_eq!(t.call("POST", "/api/schedules/Past123456/rows", json!({ "name": "B", "mask": 1 }), "").await.0, 404);
    t.make("Newer12345", TOK).await; // a save clears it out
    assert_eq!((t.count("schedules"), t.count("people")), (2, 2));
}

#[tokio::test]
async fn a_live_database_opens_and_is_kept() {
    let dir = fresh();
    fs::create_dir_all(&dir).unwrap();
    // As the Python server left it: its CREATE TABLE, then its ALTERs.
    Connection::open(dir.join("free.db")).unwrap().execute_batch(&format!(
        "PRAGMA journal_mode=WAL;
         CREATE TABLE schedules(slug TEXT PRIMARY KEY, start TEXT NOT NULL, days INTEGER NOT NULL, created INTEGER NOT NULL);
         CREATE TABLE people(id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, name TEXT NOT NULL,
           mask INTEGER NOT NULL, tok TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, nomask INTEGER NOT NULL DEFAULT 0);
         ALTER TABLE schedules ADD COLUMN fuse INTEGER; ALTER TABLE schedules ADD COLUMN doom INTEGER; ALTER TABLE schedules ADD COLUMN title TEXT;
         ALTER TABLE schedules ADD COLUMN alias TEXT; ALTER TABLE schedules ADD COLUMN maker INTEGER;
         CREATE UNIQUE INDEX schedules_alias ON schedules(alias COLLATE NOCASE);
         INSERT INTO schedules VALUES('AbCdE12345', '{}', 28, 0, NULL, NULL, 'Trip', 'Trip', 1);
         INSERT INTO people VALUES(1, 'AbCdE12345', 'Mary', 5, '{}', 0, 0, 2);", day(0), sha(TOK.as_bytes()))).unwrap();
    for _ in 0..2 {
        let t = T::at(&dir); // and again: nothing changes
        let got = t.get("/api/schedules/trip").await.1;
        assert_eq!((&got["title"], &got["rows"][0]), (&json!("Trip"), &json!({ "id": 1, "name": "Mary", "mask": 5, "no": 2 })));
        assert_eq!(t.call("PUT", "/api/schedules/AbCdE12345", json!({ "fuse": 0 }), TOK).await.0, 200);
    }
}

#[tokio::test]
async fn a_broken_database_is_an_error_not_a_missing_schedule() {
    let t = T::new();
    t.make("AbCdE12345", TOK).await;
    t.sql("ALTER TABLE people RENAME TO gone");
    assert_eq!(t.get("/api/schedules/AbCdE12345").await, (500, json!({ "error": "server error" }))); // a 404 would forget the edit key
    assert_eq!(t.call("PUT", "/api/schedules/AbCdE12345", json!({ "fuse": 0 }), TOK).await.0, 500);
    t.sql("ALTER TABLE schedules RENAME TO gone2");
    assert_eq!(t.get("/health").await.0, 503);
}

#[tokio::test]
async fn limits_count_by_address() {
    let t = T::new();
    let ip = |s: &str| s.parse::<IpAddr>().unwrap();
    assert!((0..10).all(|_| t.0.allow(Limit::Create, ip("1.2.3.4"))));
    assert!(!t.0.allow(Limit::Create, ip("1.2.3.4")) && !t.0.allow(Limit::Create, ip("::ffff:1.2.3.4")));
    assert!(t.0.allow(Limit::Create, ip("1.2.3.5")) && t.0.allow(Limit::Read, ip("1.2.3.4")));
    assert!((0..10).all(|i| t.0.allow(Limit::Create, ip(&format!("2001:db8:1:2::{i}")))));
    assert!(!t.0.allow(Limit::Create, ip("2001:db8:1:2:ffff::1")) && t.0.allow(Limit::Create, ip("2001:db8:1:3::1"))); // one /64, one count
    for i in 0..20_005u32 {
        assert!(t.0.allow(Limit::Read, IpAddr::V4((0x0a00_0000 + i).into()))); // a flood never turns a newcomer away
    }
    assert!(t.0.hits.lock().unwrap().len() <= 20_001);
    t.0.hits.lock().unwrap().clear();
    for i in 0..21 {
        assert_eq!(t.raw("POST", "/api/log", "{}", &[]).await.0, if i < 20 { 200 } else { 429 });
    }
}

#[tokio::test]
async fn pages_files_and_headers() {
    let t = T::new();
    for page in ["/", "/s/AbCdE12345", "/s/Team-Dinner", "/palette"] {
        let (code, h, body) = t.raw("GET", page, "", &[]).await;
        assert_eq!((code, &h["x-frame-options"], body.len()), (200, &HeaderValue::from_static("DENY"), include_bytes!("../../site/index.html").len()));
        assert!(h["content-security-policy"].to_str().unwrap().contains("font-src 'none'"));
        let (code, _, body) = t.raw("HEAD", page, "", &[]).await;
        assert_eq!((code, body.len()), (200, 0));
    }
    assert!(String::from_utf8_lossy(&t.raw("GET", "/privacy", "", &[]).await.2).contains("contact@windthorndevelopment.com"));
    let ios: Value = serde_json::from_str(&fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../app/src-tauri/tauri.ios.conf.json")).unwrap_or("null".into())).unwrap();
    if let (Some(team), Some(id)) = (ios["bundle"]["iOS"]["developmentTeam"].as_str(), ios["identifier"].as_str()) { // the image has no app/
        assert!(APPLE.contains(&format!("\"{team}.{id}\"")));
    }
    for gone in ["/s/no_such.page", "/s/", "/%00", "/../Cargo.toml", "/qa", "/qa.js", "/api/nothing"] {
        assert_eq!(t.raw("GET", gone, "", &[]).await.0, 404, "{gone}");
    }
    let (_, h, _) = t.raw("GET", "/app.js", "", &[]).await;
    assert_eq!((&h["content-type"], &h["cache-control"]), (&HeaderValue::from_static("text/javascript"), &HeaderValue::from_static("no-cache")));
    let tag = h["etag"].to_str().unwrap();
    assert_eq!(t.raw("GET", "/app.js", "", &[("if-none-match", tag)]).await.0, 304);
    assert_eq!(t.raw("GET", "/app.js", "", &[("if-none-match", &format!("W/{tag}"))]).await.0, 304);
    assert_eq!(t.raw("GET", "/style.css", "", &[("if-none-match", tag)]).await.0, 200); // another file, or another version of it
    assert_eq!(t.get("/health").await.1["ok"], true);
    let on_disk = fs::read_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/../site")).unwrap().map(|f| format!("/{}", f.unwrap().file_name().display()));
    let mut on_disk: Vec<_> = on_disk.collect();
    let mut built_in: Vec<_> = SITE.iter().map(|f| f.0.to_string()).collect();
    on_disk.sort();
    built_in.sort();
    assert_eq!(on_disk, built_in); // a new file in site/ is served only once it is listed
}

#[tokio::test]
async fn only_our_app_may_call_from_elsewhere() {
    let t = T::new();
    let body = new(json!({})).to_string();
    let app = [("origin", APPS[0]), ("sec-fetch-site", "cross-site")];
    let (code, h, _) = t.raw("OPTIONS", "/api/schedules", "", &app).await;
    assert_eq!((code, &h["access-control-allow-origin"], &h["access-control-allow-headers"]),
        (204, &HeaderValue::from_static(APPS[0]), &HeaderValue::from_static("content-type, edit-token, page")));
    let (code, h, _) = t.raw("POST", "/api/schedules", &body, &app).await;
    assert_eq!((code, &h["access-control-allow-origin"]), (201, &HeaderValue::from_static(APPS[0])));
    let other = [("origin", "https://evil.example"), ("sec-fetch-site", "cross-site")];
    let (code, h, _) = t.raw("POST", "/api/schedules", &body, &other).await;
    assert_eq!((code, h.get("access-control-allow-origin")), (403, None));
    assert_eq!(t.raw("GET", "/api/schedules/AbCdE12345", "", &other).await.1.get("access-control-allow-origin"), None);
}

#[test]
fn page_errors_lose_their_private_parts() {
    assert_eq!(scrub("bad /s/AbCdE12345 and /api/schedules/Team-Dinner/rows\nnext", 300), "bad /s/~ and /api/schedules/~/rows next");
    assert_eq!(scrub("/s/ /s/a/s/b", 300), "/s/ /s/~/s/~");
    assert_eq!(scrub(&"é".repeat(400), 300).chars().count(), 300);
}

/// A clear-out that fails halfway leaves nothing open, so the next save still works.
#[test]
fn a_failed_clear_out_blocks_nothing() {
    let con = Connection::open_in_memory().unwrap();
    con.execute_batch(SCHEMA).unwrap();
    con.execute_batch("INSERT INTO schedules(slug,start,days,created) VALUES('aaaaaaaaaa','2020-01-01',28,0); ALTER TABLE people RENAME TO p;").unwrap();
    assert!(expire(&con).is_err() && con.is_autocommit());
    con.execute_batch("ALTER TABLE p RENAME TO people").unwrap();
    expire(&con).unwrap();
    assert_eq!(con.query_row("SELECT COUNT(*) FROM schedules", [], |r| r.get::<_, i64>(0)).unwrap(), 0);
}

#[tokio::test]
async fn pages_hear_each_others_changes() {
    use futures_util::StreamExt;
    let t = T::new();
    t.make("AbCdE12345", TOK).await;
    t.make("Other12345", &tok('o')).await;
    let app = t.0.clone().router().layer(MockConnectInfo(SocketAddr::from(([127, 0, 0, 1], 1))));
    let req = Request::get("/api/schedules/AbCdE12345/live/mine").body(Body::empty()).unwrap();
    let res = app.oneshot(req).await.unwrap();
    assert_eq!((res.status(), &res.headers()[CONTENT_TYPE]), (StatusCode::OK, &HeaderValue::from_static("text/event-stream")));
    let mut events = res.into_body().into_data_stream();
    let title = async |page: &str, slug: &str, fuse: &str| {
        let body = format!(r#"{{"title":"Trip"{fuse}}}"#);
        t.raw("PUT", &format!("/api/schedules/{slug}"), &body, &[("edit-token", &tok('o')), ("page", page)]).await.0
    };
    assert_eq!(title("mine", "AbCdE12345", "").await, 200); // its own change: not heard
    assert_eq!(title("theirs", "AbCdE12345", r#","fuse":59"#).await, 403); // refused: nothing changed
    assert_eq!(title("theirs", "Other12345", "").await, 200); // another schedule
    assert_eq!(title("theirs", "AbCdE12345", "").await, 200); // heard
    let got = tokio::time::timeout(Duration::from_millis(300), events.next()).await.expect("an event").unwrap().unwrap();
    assert_eq!(&got[..], b"data: changed\n\n");
    assert!(tokio::time::timeout(Duration::from_millis(300), events.next()).await.is_err(), "only the one");
    assert_eq!(t.get("/api/schedules/AbCdE-2345/live/x").await.0, 404); // not a schedule's code: nothing to listen to
}
