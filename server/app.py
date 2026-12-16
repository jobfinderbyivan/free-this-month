"""Free This Month server: serves site/ and the schedules API. Standard library only.

Run:   py -3 server/app.py            (http://localhost:8000, set PORT to change)
Data:  one SQLite file, DATA_DIR/free.db (default server/free.db; FREE_DB overrides).
Env:   PORT (8000), HOST (127.0.0.1 locally, 0.0.0.0 in the image), DATA_DIR, TRUST_PROXY=1 behind Railway.

Privacy: no accounts, cookies or logs. Stored: slug, start date, length, its title and name-address if its maker gave them,
its self-destruct, and per person the name, the days,
a SHA-256 of their edit token and two timestamps. IP addresses live only in the in-memory rate limits.
A schedule is deleted 30 days after its last day.
"""
import datetime
import hashlib
import hmac
import json
import os
import re
import secrets
import shutil
import sqlite3
import threading
import time
import unicodedata
from collections import defaultdict, deque
from contextlib import contextmanager
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.join(os.path.dirname(HERE), "site")
DATA_DIR = os.environ.get("DATA_DIR") or HERE
DB_PATH = os.environ.get("FREE_DB") or os.path.join(DATA_DIR, "free.db")
COMMIT = (os.environ.get("RAILWAY_GIT_COMMIT_SHA") or "")[:7] or "local"
# Only its own files. font-src 'none': every letter on screen is drawn by site/glyphs.js.
CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'none'; "
       "connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
MAX_BODY = 4096
MAX_CONNS = 100
MAX_SCHEDULES = 200000
MAX_PEOPLE = 121         # rows per schedule: one for each of the wheel's names (NAMES in site/app.js)
MAX_NAME = 24            # non-space characters, as site/icon.js counts them
MAX_TITLE = 40           # a schedule's title, spaces included
TRUST_PROXY = os.environ.get("TRUST_PROXY") == "1"
LIMITS = {"create": (10, 60), "row": (30, 60), "read": (240, 60)}  # per client address, in memory only
SPECIALS = set("0123456789-_.'&+!?@#")
SLUG = re.compile(r"^[A-Za-z0-9]{10}$")
# A schedule's name-address: its title as its link (letters, digits and dashes), beside the slug, which stays its id
ALIAS = re.compile(r"^[A-Za-z0-9-]{1,40}$")
PAGE = re.compile(r"^/(s/[A-Za-z0-9-]{1,40}|palette)?$")
R_GET = re.compile(r"^/api/schedules/([A-Za-z0-9-]{1,40})$")  # read by slug or by name-address
R_ONE = re.compile(r"^/api/schedules/([A-Za-z0-9]{10})$")
R_ROWS = re.compile(r"^/api/schedules/([A-Za-z0-9]{10})/rows$")
R_ROW = re.compile(r"^/api/schedules/([A-Za-z0-9]{10})/rows/([0-9]{1,12})$")
# 30 days after the last day, or sooner when its maker lit a fuse (doom: when it runs out, Unix seconds)
LIVE = "date(start, '+' || (days + 29) || ' days') >= date('now') AND (doom IS NULL OR doom > CAST(strftime('%s', 'now') AS INTEGER))"
FUSES = (0, 59, 86400, 604800, 2592000)  # off, 59 seconds, a day, a week, 30 days

SCHEMA = """
CREATE TABLE IF NOT EXISTS schedules(slug TEXT PRIMARY KEY, start TEXT NOT NULL, days INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS people(id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, name TEXT NOT NULL,
  mask INTEGER NOT NULL, tok TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, nomask INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS people_slug ON people(slug, id);
"""


@contextmanager
def db():
    con = sqlite3.connect(DB_PATH, timeout=10)
    try:
        con.execute("PRAGMA journal_mode=WAL")
        yield con
        con.commit()
    finally:
        con.close()  # sqlite3's own `with` only commits; an unclosed file blocks deletes on Windows


def expire(con):
    con.execute("DELETE FROM schedules WHERE NOT (%s)" % LIVE)
    con.execute("DELETE FROM people WHERE slug NOT IN (SELECT slug FROM schedules)")


def init_db():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    with db() as con:
        con.executescript(SCHEMA)
        if "nomask" not in [c[1] for c in con.execute("PRAGMA table_info(people)")]:  # databases made before the no-days
            con.execute("ALTER TABLE people ADD COLUMN nomask INTEGER NOT NULL DEFAULT 0")
        if "doom" not in [c[1] for c in con.execute("PRAGMA table_info(schedules)")]:  # and before the self-destruct
            con.execute("ALTER TABLE schedules ADD COLUMN fuse INTEGER")
            con.execute("ALTER TABLE schedules ADD COLUMN doom INTEGER")
        if "alias" not in [c[1] for c in con.execute("PRAGMA table_info(schedules)")]:  # and before titles
            con.execute("ALTER TABLE schedules ADD COLUMN title TEXT")
            con.execute("ALTER TABLE schedules ADD COLUMN alias TEXT")
        con.execute("CREATE UNIQUE INDEX IF NOT EXISTS schedules_alias ON schedules(alias COLLATE NOCASE)")
        expire(con)
        con.execute("UPDATE schedules SET days = 28 WHERE days < 28")  # every schedule is four weeks; older ones grow to it


def clean_name(s):
    """The display name, or None. Same rules as site/icon.js: NFKC, collapsed spaces, letters, digits and ten specials."""
    if not isinstance(s, str):
        return None
    s = " ".join(unicodedata.normalize("NFKC", s).split())
    chars = [c for c in s if c != " "]
    if not 1 <= len(chars) <= MAX_NAME or any(not (c in SPECIALS or unicodedata.category(c).startswith("L")) for c in chars):
        return None
    return s


def clean_title(s):
    """A schedule's title, '' for none, or None if not allowed: as a name (letters, digits, ten specials), spaces kept, up to 40."""
    if not isinstance(s, str):
        return None
    s = " ".join(unicodedata.normalize("NFKC", s).split())
    if len(s) > MAX_TITLE or any(not (c == " " or c in SPECIALS or unicodedata.category(c).startswith("L")) for c in s):
        return None
    return s


def sha(tok):
    return hashlib.sha256(tok.encode()).hexdigest()


_hits = defaultdict(deque)
_lock = threading.Lock()


def allow(bucket, ip, now=None):
    n, per = LIMITS[bucket]
    now = time.monotonic() if now is None else now
    with _lock:
        if len(_hits) > 20000:  # bound memory: forget idle clients, and refuse new ones if still full
            for k in [k for k, v in list(_hits.items()) if not v or now - v[-1] > per]:
                del _hits[k]
            if len(_hits) > 20000 and (bucket, ip) not in _hits:
                return False
        q = _hits[(bucket, ip)]
        while q and now - q[0] > per:
            q.popleft()
        if len(q) >= n:
            return False
        q.append(now)
        return True


class Handler(SimpleHTTPRequestHandler):
    timeout = 10  # seconds a client may stall mid-request (slowloris)
    extensions_map = {".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".html": "text/html"}

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=SITE, **kw)

    # --- plumbing -------------------------------------------------------
    def log_message(self, *a):  # no access log: it would hold visitor addresses
        pass

    def ip(self):
        return (TRUST_PROXY and self.headers.get("X-Real-IP")) or self.client_address[0]

    def version_string(self):
        return "freethismonth"

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        if TRUST_PROXY and self.headers.get("X-Forwarded-Proto") == "https":
            self.send_header("Strict-Transport-Security", "max-age=15552000")
        if not self.path.startswith(("/api/", "/health")):
            self.send_header("Content-Security-Policy", CSP)
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def reply(self, code, obj=None):
        body = json.dumps(obj if obj is not None else {}).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def body(self):
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            n = -1
        if n < 0 or n > MAX_BODY:
            self.reply(413, {"error": "too large"})
            return None
        try:
            obj = json.loads(self.rfile.read(n) or b"{}")
        except ValueError:
            obj = None
        if not isinstance(obj, dict):
            self.reply(400, {"error": "bad json"})
            return None
        return obj

    def limited(self, bucket):
        if allow(bucket, self.ip()):
            return False
        self.reply(429, {"error": "slow down"})
        return True

    def fields(self, obj, days):
        """(name, yes-days, no-days) or None. Each mask has one bit per day; a day in neither is tentative."""
        name, mask, no = clean_name(obj.get("name")), obj.get("mask"), obj.get("no", 0)
        ok = lambda m: isinstance(m, int) and not isinstance(m, bool) and 0 <= m < 1 << days
        if name is None or not ok(mask) or not ok(no) or mask & no:
            self.reply(400, {"error": "bad row"})
            return None
        return name, mask, no

    def write(self, route, *args):
        if self.headers.get("Sec-Fetch-Site") == "cross-site":
            return self.reply(403, {"error": "cross-site"})
        if self.limited("create" if route == "create" else "row"):
            return
        try:
            obj = {} if route in ("delete", "destroy") else self.body()
            if obj is not None:
                getattr(self, "w_" + route)(obj, *args)
        except Exception:  # never leave a client hanging; the cause is not echoed back
            self.reply(500, {"error": "server error"})

    # --- routes ---------------------------------------------------------
    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/health":
            return self.health()
        if PAGE.match(path):
            self.path = "/index.html"
            return super().do_GET()
        if not path.startswith("/api/"):
            return super().do_GET()
        m = R_GET.match(path)
        if not m:
            return self.reply(404, {"error": "not found"})
        if self.limited("read"):
            return
        with db() as con:  # a slug first, then a name-address in any case
            s = con.execute("SELECT slug, start, days, fuse, doom, title, alias FROM schedules WHERE (slug=? OR alias=? COLLATE NOCASE) "
                            "AND %s ORDER BY slug=? DESC LIMIT 1" % LIVE, (m[1], m[1], m[1])).fetchone()
            rows = s and con.execute("SELECT id, name, mask, nomask FROM people WHERE slug=? ORDER BY id", (s[0],)).fetchall()
        if not s:
            return self.reply(404, {"error": "not found"})
        # left: seconds until it self-destructs, so a page's clock being off doesn't matter. The first row is the maker's.
        self.reply(200, {"slug": s[0], "start": s[1], "days": s[2], "fuse": s[3] or 0, "left": s[4] and s[4] - int(time.time()),
                         "title": s[5] or "", "alias": s[6], "rows": [{"id": i, "name": n, "mask": k, "no": x} for i, n, k, x in rows]})

    def do_POST(self):
        path = urlsplit(self.path).path
        if path == "/api/schedules":
            return self.write("create")
        m = R_ROWS.match(path)
        if m:
            return self.write("add", m[1])
        self.reply(404, {"error": "not found"})

    def do_PUT(self):
        path = urlsplit(self.path).path
        m = R_ROW.match(path)
        if m:
            return self.write("edit", m[1], int(m[2]))
        m = R_ONE.match(path)
        return self.write("settings", m[1]) if m else self.reply(404, {"error": "not found"})

    def do_DELETE(self):
        path = urlsplit(self.path).path
        m = R_ROW.match(path)
        if m:
            return self.write("delete", m[1], int(m[2]))
        m = R_ONE.match(path)
        return self.write("destroy", m[1]) if m else self.reply(404, {"error": "not found"})

    def health(self):
        """Fixed public fields only. 503 when the data directory is not writable, so a broken deploy never replaces a working one."""
        try:
            probe = os.path.join(os.path.dirname(DB_PATH), ".health")
            with open(probe, "w") as f:
                f.write(str(time.time()))
            with db() as con:
                con.execute("SELECT COUNT(*) FROM schedules").fetchone()
            free = round(shutil.disk_usage(os.path.dirname(DB_PATH)).free / 1_000_000)
        except Exception:
            return self.reply(503, {"ok": False, "commit": COMMIT})
        self.reply(200, {"ok": True, "commit": COMMIT, "disk_free_mb": free, "warnings": ["disk low"] if free < 100 else []})

    def w_create(self, obj):
        days = obj.get("days")
        try:
            start = datetime.date.fromisoformat(obj.get("start"))
        except (TypeError, ValueError):
            start = None
        # The creator's local date is at most a day off UTC; two days of slack.
        # Every schedule is stored as 28 days; pages loaded before that may still send 7 or 14.
        if days not in (7, 14, 28) or isinstance(days, bool) or not start or abs((start - datetime.datetime.now(datetime.timezone.utc).date()).days) > 2:
            return self.reply(400, {"error": "bad schedule"})
        # The browser picks the slug (10 of [A-Za-z0-9], 59.5 bits) so it can open the share sheet inside the tap.
        slug = obj.get("slug")
        if not (isinstance(slug, str) and SLUG.match(slug)):
            return self.reply(400, {"error": "bad slug"})
        row = self.fields(obj, days)
        if not row:
            return
        now, tok = int(time.time()), secrets.token_urlsafe(24)
        with db() as con:
            expire(con)
            if con.execute("SELECT COUNT(*) FROM schedules").fetchone()[0] >= MAX_SCHEDULES:
                return self.reply(503, {"error": "full"})
            if con.execute("SELECT 1 FROM schedules WHERE slug=? OR alias=? COLLATE NOCASE", (slug, slug)).fetchone():
                return self.reply(409, {"error": "taken"})
            con.execute("INSERT INTO schedules(slug,start,days,created) VALUES(?,?,?,?)", (slug, start.isoformat(), 28, now))
            cur = con.execute("INSERT INTO people(slug,name,mask,nomask,tok,created,updated) VALUES(?,?,?,?,?,?,?)",
                              (slug, *row, sha(tok), now, now))
        self.reply(201, {"slug": slug, "id": cur.lastrowid, "tok": tok})

    def w_add(self, obj, slug):
        now, tok = int(time.time()), secrets.token_urlsafe(24)
        with db() as con:
            s = con.execute("SELECT days FROM schedules WHERE slug=? AND %s" % LIVE, (slug,)).fetchone()
            if not s:
                return self.reply(404, {"error": "not found"})
            row = self.fields(obj, s[0])
            if not row:
                return
            if con.execute("SELECT COUNT(*) FROM people WHERE slug=?", (slug,)).fetchone()[0] >= MAX_PEOPLE:
                return self.reply(409, {"error": "full"})
            cur = con.execute("INSERT INTO people(slug,name,mask,nomask,tok,created,updated) VALUES(?,?,?,?,?,?,?)",
                              (slug, *row, sha(tok), now, now))
        self.reply(201, {"id": cur.lastrowid, "tok": tok})

    def owned(self, con, slug, rid):
        """The schedule's length if the Edit-Token header owns this row, else None (and the reply is sent)."""
        r = con.execute("SELECT p.tok, s.days FROM people p JOIN schedules s USING(slug) WHERE p.id=? AND p.slug=? AND %s" % LIVE,
                        (rid, slug)).fetchone()
        if not r:
            self.reply(404, {"error": "not found"})
            return None
        if not hmac.compare_digest(r[0], sha(self.headers.get("Edit-Token") or "")):
            self.reply(403, {"error": "not yours"})
            return None
        return r[1]

    def w_edit(self, obj, slug, rid):
        with db() as con:
            days = self.owned(con, slug, rid)
            row = days and self.fields(obj, days)
            if not row:
                return
            con.execute("UPDATE people SET name=?, mask=?, nomask=?, updated=? WHERE id=?", (*row, int(time.time()), rid))
        self.reply(200, {"ok": True})

    def w_settings(self, obj, slug):
        """The maker (the schedule's first row) changes any of: its self-destruct (fuse), its title, its name-address (alias,
        null for none). A name-address another schedule has, as its own or as its slug, is taken: 409."""
        sets, out = {}, {}
        if "fuse" in obj:
            fuse = obj["fuse"]
            if fuse not in FUSES or isinstance(fuse, bool):
                return self.reply(400, {"error": "bad fuse"})
            sets["fuse"], sets["doom"], out["left"] = fuse or None, fuse and int(time.time()) + fuse or None, fuse or None
        if "title" in obj:
            title = clean_title(obj["title"])
            if title is None:
                return self.reply(400, {"error": "bad title"})
            sets["title"] = title or None
        if "alias" in obj:
            alias = obj["alias"]
            if alias is not None and not (isinstance(alias, str) and ALIAS.match(alias)):
                return self.reply(400, {"error": "bad alias"})
            sets["alias"] = out["alias"] = alias
        if not sets:
            return self.reply(400, {"error": "nothing to change"})
        with db() as con:
            if not self.maker(con, slug):
                return
            if sets.get("alias"):
                expire(con)  # a schedule that has run out gives its name-address up
            if sets.get("alias") and con.execute("SELECT 1 FROM schedules WHERE slug<>? AND (alias=? COLLATE NOCASE OR slug=? COLLATE NOCASE)",
                                                 (slug, sets["alias"], sets["alias"])).fetchone():
                return self.reply(409, {"error": "taken"})
            try:
                con.execute("UPDATE schedules SET %s WHERE slug=?" % ", ".join(k + "=?" for k in sets), (*sets.values(), slug))
            except sqlite3.IntegrityError:  # taken a moment ago by another schedule
                return self.reply(409, {"error": "taken"})
        self.reply(200, out)

    def w_destroy(self, obj, slug):
        """The maker deletes the schedule now, every row with it (the candle's firecracker)."""
        with db() as con:
            if not self.maker(con, slug):
                return
            con.execute("DELETE FROM people WHERE slug=?", (slug,))
            con.execute("DELETE FROM schedules WHERE slug=?", (slug,))
        self.reply(200, {"ok": True})

    def maker(self, con, slug):
        """True when the Edit-Token is the maker's (the schedule's first row's); otherwise it has replied 404 or 403."""
        r = con.execute("SELECT p.tok FROM people p JOIN schedules s USING(slug) WHERE p.slug=? AND %s ORDER BY p.id LIMIT 1" % LIVE,
                        (slug,)).fetchone()
        ok = bool(r) and hmac.compare_digest(r[0], sha(self.headers.get("Edit-Token") or ""))
        if not ok:
            self.reply(403 if r else 404, {"error": "not the maker" if r else "not found"})
        return ok

    def w_delete(self, obj, slug, rid):
        with db() as con:
            if not self.owned(con, slug, rid):
                return
            con.execute("DELETE FROM people WHERE id=?", (rid,))
        self.reply(200, {"ok": True})


class Server(ThreadingHTTPServer):
    daemon_threads = True
    slots = threading.BoundedSemaphore(MAX_CONNS)

    def process_request(self, request, client_address):
        if not self.slots.acquire(blocking=False):  # over the cap: drop, do not queue
            return self.shutdown_request(request)
        super().process_request(request, client_address)

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()


def make_server(port=8000, host=None):
    host = host or os.environ.get("HOST", "127.0.0.1")  # the image sets HOST=0.0.0.0; locally only this PC can connect
    init_db()
    return Server((host, port), Handler)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    srv = make_server(port)
    print("Free This Month on http://localhost:%d  (data in %s)" % (port, DB_PATH))
    srv.serve_forever()
