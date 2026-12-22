"""Free This Month server: serves site/ and the schedules API. Standard library only.

Run:   py -3 server/app.py            (http://localhost:8000, set PORT to change)
Data:  one SQLite file, DATA_DIR/free.db (default server/free.db; FREE_DB overrides).
Env:   PORT (8000), HOST (127.0.0.1 locally, 0.0.0.0 in the image), DATA_DIR, TRUST_PROXY=1 behind Railway.

Privacy: no accounts, cookies or access logs. Errors are logged to stderr (Railway keeps it): what failed, where, and the
version, never an address, name, title, token or schedule code; pages report theirs to POST /api/log (site/report.js). Stored: slug, start date, length, its title and name-address if its maker gave them,
its self-destruct, and per person the name, the days,
a SHA-256 of their edit token and two timestamps. IP addresses live only in the in-memory rate limits.
A schedule is deleted 30 days after its last day, or when its self-destruct runs out: at the next save anywhere, or as soon
as someone asks for it after that.
"""
import datetime
import hashlib
import hmac
import ipaddress
import json
import logging
import os
import re
import secrets
import shutil
import signal
import socket
import sqlite3
import sys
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
DB_PATH = os.path.abspath(os.environ.get("FREE_DB") or os.path.join(DATA_DIR, "free.db"))
COMMIT = (os.environ.get("RAILWAY_GIT_COMMIT_SHA") or "")[:7] or "local"
# Only its own files. font-src 'none': every letter on screen is drawn by site/glyphs.js.
CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'none'; "
       "connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
MAX_BODY = 4096
MAX_CONNS = 100
DEADLINE = 30         # seconds a connection may take in all, however it trickles
MAX_SCHEDULES = 200000
MAX_PEOPLE = 121         # rows per schedule: one for each of the wheel's names (NAMES in site/app.js)
MAX_NAME = 24            # non-space characters, as site/icon.js counts them
MAX_TITLE = 40           # a schedule's title, spaces included
TRUST_PROXY = os.environ.get("TRUST_PROXY") == "1"
# test/qa.py sets QA=1: the QA page (test/qa.html, test/qa.js) is served at /qa and may hold the app in a frame. Never in production.
QA = os.environ.get("QA") == "1"
QA_FILES = {"/qa": ("qa.html", "text/html; charset=utf-8"), "/qa.js": ("qa.js", "text/javascript")}
LIMITS = {"create": (10, 60), "row": (300, 60), "read": (240, 60), "log": (20, 600)}  # per client address, in memory only
log = logging.getLogger("freethismonth")
# A page's error report: these fields only, each cut to its length, and any schedule's code or name-address in a path blanked.
REPORT = {"kind": 24, "msg": 300, "at": 200, "app": 5}
SCHEDULE_PATH = re.compile(r"(/s/|/api/schedules/)[A-Za-z0-9-]+")
CONTROL = re.compile(r"[\x00-\x1f\x7f]")
SPECIALS = set("0123456789-_.'&+!?@#")
SLUG = re.compile(r"^[A-Za-z0-9]{10}\Z")
# A schedule's name-address: its title as its link (letters, digits and dashes), beside the slug, which stays its id
ALIAS = re.compile(r"^[A-Za-z0-9-]{1,40}\Z")
PAGE = re.compile(r"^/(s/[A-Za-z0-9-]{1,40}|palette)?$")
R_GET = re.compile(r"^/api/schedules/([A-Za-z0-9-]{1,40})$")  # read by slug or by name-address
R_ONE = re.compile(r"^/api/schedules/([A-Za-z0-9]{10})$")
R_ROWS = re.compile(r"^/api/schedules/([A-Za-z0-9]{10})/rows$")
R_ROW = re.compile(r"^/api/schedules/([A-Za-z0-9]{10})/rows/([0-9]{1,12})$")
# 30 days after the last day, or sooner when its maker lit a fuse (doom: when it runs out, Unix seconds)
LIVE = "date(start, '+' || (days + 29) || ' days') >= date('now') AND (doom IS NULL OR doom > CAST(strftime('%s', 'now') AS INTEGER))"
FUSES = (0, 59, 86400, 604800, 2592000)  # off, 59 seconds, a day, a week, 30 days
# An edit token the page made itself: a retry after a lost answer then finds the row it made instead of making another.
TOKEN = re.compile(r"[A-Za-z0-9_-]{32,64}")

SCHEMA = """
CREATE TABLE IF NOT EXISTS schedules(slug TEXT PRIMARY KEY, start TEXT NOT NULL, days INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS people(id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, name TEXT NOT NULL,
  mask INTEGER NOT NULL, tok TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, nomask INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS people_slug ON people(slug, id);
"""


_tidied = float("-inf")  # not 0: on Linux the monotonic clock counts from boot, and a fresh machine is under a minute old


@contextmanager
def db(write=False):
    """A connection, committed if the block finishes. write: the block holds the write lock from its first read (so a check
    and the change it allows can't interleave with another write), and schedules that have run out are deleted first."""
    global _tidied
    con = sqlite3.connect(DB_PATH, timeout=10)
    try:
        con.execute("PRAGMA journal_mode=WAL")
        if write:
            con.execute("BEGIN IMMEDIATE")
            if time.monotonic() - _tidied > 60:  # at most once a minute, so a busy server doesn't scan on every save
                _tidied = time.monotonic()
                expire(con)
        yield con
        con.commit()
    finally:
        con.close()  # sqlite3's own `with` only commits; an unclosed file blocks deletes on Windows


def expire(con):
    con.execute("DELETE FROM schedules WHERE NOT (%s)" % LIVE)
    con.execute("DELETE FROM people WHERE slug NOT IN (SELECT slug FROM schedules)")


def hand_over(con, slug=None):
    """A schedule whose maker left (or that has none) goes to its next row, the earliest joined; to no one while it's empty."""
    con.execute("UPDATE schedules SET maker = (SELECT MIN(id) FROM people p WHERE p.slug = schedules.slug) "
                "WHERE (maker IS NULL OR maker NOT IN (SELECT id FROM people))" + " AND slug=?" * bool(slug), (slug,) * bool(slug))


def init_db():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    with db() as con:
        con.executescript(SCHEMA)
        con.execute("BEGIN IMMEDIATE")  # after executescript, which commits: an upgrade cut short is undone, and done again next start
        if "nomask" not in [c[1] for c in con.execute("PRAGMA table_info(people)")]:  # databases made before the no-days
            con.execute("ALTER TABLE people ADD COLUMN nomask INTEGER NOT NULL DEFAULT 0")
        if "doom" not in [c[1] for c in con.execute("PRAGMA table_info(schedules)")]:  # and before the self-destruct
            con.execute("ALTER TABLE schedules ADD COLUMN fuse INTEGER")
            con.execute("ALTER TABLE schedules ADD COLUMN doom INTEGER")
        if "alias" not in [c[1] for c in con.execute("PRAGMA table_info(schedules)")]:  # and before titles
            con.execute("ALTER TABLE schedules ADD COLUMN title TEXT")
            con.execute("ALTER TABLE schedules ADD COLUMN alias TEXT")
        if "maker" not in [c[1] for c in con.execute("PRAGMA table_info(schedules)")]:  # before the maker was kept by id
            con.execute("ALTER TABLE schedules ADD COLUMN maker INTEGER")
        hand_over(con)  # older schedules, and any whose maker left before it was handed on
        con.execute("CREATE UNIQUE INDEX IF NOT EXISTS schedules_alias ON schedules(alias COLLATE NOCASE)")
        expire(con)
        con.execute("UPDATE schedules SET days = 28 WHERE days < 28")  # every schedule is four weeks; older ones grow to it


def mark(c):
    return unicodedata.category(c).startswith("M")


def allowed(c):
    return c in SPECIALS or unicodedata.category(c)[0] in "LM"


def clean_name(s):
    """The display name, or None. As site/icon.js: NFKC, collapsed spaces, letters (with their marks), digits and ten specials."""
    if not isinstance(s, str):
        return None
    s = " ".join(unicodedata.normalize("NFKC", s).split())
    chars = [c for c in s if c != " "]
    if not 1 <= len(chars) <= MAX_NAME or not all(map(allowed, chars)) or all(map(mark, chars)):
        return None
    return s


def clean_title(s):
    """A schedule's title, '' for none, or None if not allowed: as a name (letters, digits, ten specials), spaces kept, up to 40."""
    if not isinstance(s, str):
        return None
    s = " ".join(unicodedata.normalize("NFKC", s).split())
    if len(s) > MAX_TITLE or not all(c == " " or allowed(c) for c in s):
        return None
    return s


def page_report(obj):
    """The loggable part of a page's error report: known fields only, plain text, short, with no schedule's code in it."""
    out = {"v": COMMIT}
    for k, n in REPORT.items():
        v = obj.get(k)
        if isinstance(v, (str, int, float)):  # bool is an int
            out[k] = SCHEDULE_PATH.sub(r"\1~", CONTROL.sub(" ", str(v)))[:n]
    return out


def new_tok(obj):
    t = obj.get("tok")
    return t if isinstance(t, str) and TOKEN.fullmatch(t) else secrets.token_urlsafe(24)


def sha(tok):
    return hashlib.sha256(tok.encode()).hexdigest()


_hits = defaultdict(deque)
_lock = threading.Lock()


def client(ip):
    """Whom a limit counts: the address, or for IPv6 its /64, which one subscriber or server usually holds whole."""
    try:
        a = ipaddress.ip_address(ip)
    except ValueError:
        return ip
    return str(ipaddress.ip_network((a, 64), strict=False)) if a.version == 6 and not a.ipv4_mapped else ip


def allow(bucket, ip, now=None):
    n, per = LIMITS[bucket]
    now = time.monotonic() if now is None else now
    with _lock:
        if len(_hits) > 20000:  # bound memory: forget idle clients, then the longest-known ones (never refuse a newcomer for it)
            for k in [k for k, v in _hits.items() if not v or now - v[-1] > per]:
                del _hits[k]
            for k in list(_hits)[:len(_hits) - 20000]:
                del _hits[k]
        q = _hits[(bucket, ip)]
        while q and now - q[0] > per:
            q.popleft()
        if len(q) >= n:
            return False
        q.append(now)
        return True


class Handler(SimpleHTTPRequestHandler):
    timeout = 10  # seconds a single read may stall; DEADLINE (Server) bounds the whole connection
    path, headers = "", {}  # a request line too broken to parse still gets its error page, not a crash in end_headers
    extensions_map = {".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".html": "text/html"}

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=SITE, **kw)

    # --- plumbing -------------------------------------------------------
    def log_message(self, *a):  # no access log: it would hold visitor addresses
        pass

    def ip(self):
        return client((TRUST_PROXY and self.headers.get("X-Real-IP")) or self.client_address[0])

    def version_string(self):
        return "freethismonth"

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "SAMEORIGIN" if QA else "DENY")
        self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        if TRUST_PROXY and self.headers.get("X-Forwarded-Proto") == "https":
            self.send_header("Strict-Transport-Security", "max-age=15552000")
        if not self.path.startswith(("/api/", "/health")):
            self.send_header("Content-Security-Policy", CSP.replace("frame-ancestors 'none'", "frame-ancestors 'self'") if QA else CSP)
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def parse_request(self):
        if not super().parse_request():
            return False
        try:
            urlsplit(self.path)
        except ValueError:  # e.g. "http://[": a bad request, not a traceback
            self.send_error(400)
            return False
        return True

    def send_head(self):
        try:
            path = self.translate_path(self.path)
            ims = self.headers.get("If-Modified-Since")
            if ims and os.path.isfile(path) and ims != self.date_time_string(os.path.getmtime(path)):
                del self.headers["If-Modified-Since"]  # 304 only for this very file: after a rollback the file is older, and must be sent
            return super().send_head()
        except ValueError:  # a path no file can have (an embedded null, a lone surrogate): not found
            self.send_error(404)
            return None

    def static(self):
        return super().do_HEAD() if self.command == "HEAD" else super().do_GET()

    def send(self, body):
        if self.command != "HEAD":
            self.wfile.write(body)

    def reply(self, code, obj=None):
        body = json.dumps(obj if obj is not None else {}).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.send(body)

    def body(self):
        if not (self.headers.get("Content-Type") or "").startswith("application/json"):  # other pages can't send JSON unasked
            self.reply(415, {"error": "json only"})
            return None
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
        except (ConnectionError, TimeoutError):  # the client went away mid-request: no one to answer, nothing wrong here
            pass
        except Exception:  # never leave a client hanging; the cause is logged here, not echoed back
            log.exception("%s failed", route)
            self.reply(500, {"error": "server error"})

    # --- routes ---------------------------------------------------------
    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/health":
            return self.health()
        if QA and path in QA_FILES:
            name, kind = QA_FILES[path]
            with open(os.path.join(os.path.dirname(HERE), "test", name), "rb") as f:
                body = f.read()
            self.send_response(200)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            return self.send(body)
        if PAGE.match(path):
            self.path = "/index.html"
            return self.static()
        if not path.startswith("/api/"):
            return self.static()
        m = R_GET.match(path)
        if not m:
            return self.reply(404, {"error": "not found"})
        if self.limited("read"):
            return
        try:
            with db() as con:  # a slug first, then a name-address in any case
                s = con.execute("SELECT slug, start, days, fuse, doom, title, alias, maker FROM schedules WHERE (slug=? OR alias=? COLLATE NOCASE) "
                                "AND %s ORDER BY slug=? DESC LIMIT 1" % LIVE, (m[1], m[1], m[1])).fetchone()
                rows = s and con.execute("SELECT id, name, mask, nomask FROM people WHERE slug=? ORDER BY id", (s[0],)).fetchall()
                dead = not s and con.execute("SELECT 1 FROM schedules WHERE slug=? OR alias=? COLLATE NOCASE", (m[1], m[1])).fetchone()
        except Exception:
            log.exception("read failed")
            return self.reply(500, {"error": "server error"})
        if not s:
            if dead:
                self.clear_out()  # before the answer, so whoever asks next finds it gone from disk too
            return self.reply(404, {"error": "not found"})
        # left: seconds until it self-destructs, so a page's clock being off doesn't matter. maker: the maker's row id (null while no one's in).
        self.reply(200, {"slug": s[0], "start": s[1], "days": s[2], "fuse": s[3] or 0, "left": s[4] and s[4] - int(time.time()),
                         "title": s[5] or "", "alias": s[6], "maker": s[7],
                         "rows": [{"id": i, "name": n, "mask": k, "no": x} for i, n, k, x in rows]})

    def do_HEAD(self):  # monitors and link checkers: what GET would say, without the body
        self.do_GET()

    def clear_out(self):
        """It ran out (self-destructed or expired) and nobody has saved anything since: delete it now, names and days with it."""
        try:
            with db(True) as con:
                expire(con)
        except Exception:
            log.exception("clear-out failed")

    def do_POST(self):
        path = urlsplit(self.path).path
        if path == "/api/log":
            return self.page_error()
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

    def page_error(self):
        """A page's own error (site/report.js), logged as one line of fixed fields; nothing is stored."""
        if self.headers.get("Sec-Fetch-Site") == "cross-site":
            return self.reply(403, {"error": "cross-site"})
        if self.limited("log"):
            return
        obj = self.body()
        if obj is None:
            return
        log.warning("page error %s", json.dumps(page_report(obj), ensure_ascii=True, sort_keys=True))
        self.reply(200, {})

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
            log.exception("health check failed")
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
        if type(days) is not int or days not in (7, 14, 28) or not start or abs((start - datetime.datetime.now(datetime.timezone.utc).date()).days) > 2:
            return self.reply(400, {"error": "bad schedule"})
        # The browser picks the slug (10 of [A-Za-z0-9], 59.5 bits) so it can open the share sheet inside the tap.
        slug = obj.get("slug")
        if not (isinstance(slug, str) and SLUG.match(slug)):
            return self.reply(400, {"error": "bad slug"})
        row = self.fields(obj, days)
        if not row:
            return
        now, tok = int(time.time()), new_tok(obj)
        with db(True) as con:
            expire(con)
            rid = self.again(con, slug, tok, row, now)
            if not rid:
                if con.execute("SELECT COUNT(*) FROM schedules").fetchone()[0] >= MAX_SCHEDULES:
                    return self.reply(503, {"error": "full"})
                if con.execute("SELECT 1 FROM schedules WHERE slug=? OR alias=? COLLATE NOCASE", (slug, slug)).fetchone():
                    return self.reply(409, {"error": "taken"})
                con.execute("INSERT INTO schedules(slug,start,days,created) VALUES(?,?,?,?)", (slug, start.isoformat(), 28, now))
                rid = con.execute("INSERT INTO people(slug,name,mask,nomask,tok,created,updated) VALUES(?,?,?,?,?,?,?)",
                                  (slug, *row, sha(tok), now, now)).lastrowid
                con.execute("UPDATE schedules SET maker=? WHERE slug=?", (rid, slug))
        self.reply(201, {"slug": slug, "id": rid, "tok": tok})  # only once committed, so a read straight after sees it

    def again(self, con, slug, tok, row, now):
        """The id of the row this token already made here (its answer was lost), brought up to date; else None."""
        r = con.execute("SELECT id FROM people WHERE slug=? AND tok=?", (slug, sha(tok))).fetchone()
        if r:
            con.execute("UPDATE people SET name=?, mask=?, nomask=?, updated=? WHERE id=?", (*row, now, r[0]))
        return r and r[0]

    def w_add(self, obj, slug):
        now, tok = int(time.time()), new_tok(obj)
        with db(True) as con:
            s = con.execute("SELECT days FROM schedules WHERE slug=? AND %s" % LIVE, (slug,)).fetchone()
            if not s:
                return self.reply(404, {"error": "not found"})
            row = self.fields(obj, s[0])
            if not row:
                return
            rid = self.again(con, slug, tok, row, now)
            if not rid:
                if con.execute("SELECT COUNT(*) FROM people WHERE slug=?", (slug,)).fetchone()[0] >= MAX_PEOPLE:
                    return self.reply(409, {"error": "full"})
                rid = con.execute("INSERT INTO people(slug,name,mask,nomask,tok,created,updated) VALUES(?,?,?,?,?,?,?)",
                                  (slug, *row, sha(tok), now, now)).lastrowid
                hand_over(con, slug)  # joining a schedule everyone has left makes you its maker
        self.reply(201, {"id": rid, "tok": tok})  # only once committed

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
        with db(True) as con:
            days = self.owned(con, slug, rid)
            row = days and self.fields(obj, days)
            if not row:
                return
            con.execute("UPDATE people SET name=?, mask=?, nomask=?, updated=? WHERE id=?", (*row, int(time.time()), rid))
        self.reply(200, {"ok": True})

    def w_settings(self, obj, slug):
        """The maker (see maker()) changes any of: its self-destruct (fuse), its title, its name-address (alias,
        null for none). A name-address another schedule has, as its own or as its slug, is taken: 409."""
        sets, out = {}, {}
        if "fuse" in obj:
            fuse = obj["fuse"]
            if type(fuse) is not int or fuse not in FUSES:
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
        with db(True) as con:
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
        with db(True) as con:
            if not self.maker(con, slug):
                return
            con.execute("DELETE FROM people WHERE slug=?", (slug,))
            con.execute("DELETE FROM schedules WHERE slug=?", (slug,))
        self.reply(200, {"ok": True})

    def maker(self, con, slug):
        """True when the Edit-Token is the maker's (the row made with the schedule, or the next one once it left); otherwise it has
        replied 404 or 403."""
        r = con.execute("SELECT p.tok FROM schedules s LEFT JOIN people p ON p.id = s.maker WHERE s.slug=? AND %s" % LIVE,
                        (slug,)).fetchone()
        ok = bool(r and r[0]) and hmac.compare_digest(r[0], sha(self.headers.get("Edit-Token") or ""))
        if not ok:
            self.reply(403 if r else 404, {"error": "not the maker" if r else "not found"})
        return ok

    def w_delete(self, obj, slug, rid):
        with db(True) as con:
            if not self.owned(con, slug, rid):
                return
            con.execute("DELETE FROM people WHERE id=?", (rid,))
            hand_over(con, slug)
        self.reply(200, {"ok": True})


class Server(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 128  # a link opened by a group at once: socketserver's 5 drops connections, and phones wait a second to retry
    slots = threading.BoundedSemaphore(MAX_CONNS)
    warned = float("-inf")

    def process_request(self, request, client_address):
        if not self.slots.acquire(blocking=False):  # over the cap: drop, do not queue
            if time.monotonic() - self.warned > 60:  # once a minute at most; only the accept loop runs this
                self.warned = time.monotonic()
                log.warning("over %d connections: turning visitors away", MAX_CONNS)
            return self.shutdown_request(request)
        try:
            super().process_request(request, client_address)
        except BaseException:  # no thread started, so none will give the slot back
            self.slots.release()
            raise

    def handle_error(self, request, client_address):  # socketserver's own prints the client's address: this logs only what failed
        if not isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)):  # a client that went away is not a fault
            log.exception("request failed")

    def process_request_thread(self, request, client_address):
        cut = threading.Timer(DEADLINE, self.cut, (request,))  # a client trickling a byte at a time can't hold a slot for hours
        cut.daemon = True
        cut.start()
        try:
            super().process_request_thread(request, client_address)
        finally:
            cut.cancel()
            self.slots.release()

    @staticmethod
    def cut(request):
        try:
            request.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass


def make_server(port=8000, host=None):
    host = host or os.environ.get("HOST", "127.0.0.1")  # the image sets HOST=0.0.0.0; locally only this PC can connect
    init_db()
    return Server((host, port), Handler)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s " + COMMIT + " %(message)s")  # stderr; Railway adds the time
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))  # a deploy's stop signal ends it at once (as process 1 it is otherwise ignored)
    port = int(os.environ.get("PORT", "8000"))
    srv = make_server(port)
    print("Free This Month on http://localhost:%d  (data in %s)" % (port, DB_PATH))
    srv.serve_forever()
