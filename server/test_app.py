import datetime
import json
import os
import re
import random
import socket
import sqlite3
import string
import tempfile
import threading
import time
import unicodedata
import unittest
import urllib.error
import urllib.request
from pathlib import Path

os.environ["FREE_DB"] = os.path.join(tempfile.mkdtemp(), "test.db")
import app  # noqa: E402

TODAY = datetime.datetime.now(datetime.timezone.utc).date().isoformat()


class Api(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = app.make_server(0)
        cls.base = "http://127.0.0.1:%d" % cls.srv.server_address[1]
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()

    def setUp(self):
        app._hits.clear()

    def call(self, method, path, obj=None, headers=None):
        req = urllib.request.Request(self.base + path, method=method, headers={"Content-Type": "application/json", **(headers or {})},
                                     data=None if obj is None else json.dumps(obj).encode())
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, r.headers, r.read()
        except urllib.error.HTTPError as e:
            with e:
                return e.code, e.headers, e.read()

    def json(self, *a, **kw):
        code, _, body = self.call(*a, **kw)
        return code, json.loads(body)

    def create(self, **kw):
        obj = {"slug": "".join(random.choice(string.ascii_letters) for _ in range(10)), "start": TODAY, "days": 14, "name": "Mary", "mask": 5}
        obj.update(kw)
        return self.json("POST", "/api/schedules", obj)

    def test_create_read_add_edit_delete(self):
        code, made = self.create(slug="AbCdE12345")
        self.assertEqual((code, made["slug"]), (201, "AbCdE12345"))
        self.assertEqual(self.create(slug="AbCdE12345")[0], 409)
        s = "/api/schedules/" + made["slug"]
        code, got = self.json("GET", s)
        self.assertEqual(got, {"slug": made["slug"], "start": TODAY, "days": 28, "fuse": 0, "left": None, "title": "", "alias": None, "maker": made["id"], "rows": [{"id": made["id"], "name": "Mary", "mask": 5, "no": 0}]})
        code, friend = self.json("POST", s + "/rows", {"name": "Jo", "mask": 8192, "no": 2})
        self.assertEqual(code, 201)
        row = "%s/rows/%d" % (s, friend["id"])
        self.assertEqual(self.json("PUT", row, {"name": "Jo", "mask": 1})[0], 403)
        self.assertEqual(self.json("PUT", row, {"name": "Jo", "mask": 1}, {"Edit-Token": made["tok"]})[0], 403)
        self.assertEqual(self.json("GET", s)[1]["rows"][1]["no"], 2)
        self.assertEqual(self.json("PUT", row, {"name": "Joe", "mask": 3, "no": 12}, {"Edit-Token": friend["tok"]})[0], 200)
        self.assertEqual(self.json("GET", s)[1]["rows"][1], {"id": friend["id"], "name": "Joe", "mask": 3, "no": 12})
        self.assertEqual(self.json("DELETE", row, headers={"Edit-Token": friend["tok"]})[0], 200)
        self.assertEqual(len(self.json("GET", s)[1]["rows"]), 1)
        with sqlite3.connect(app.DB_PATH) as con:  # only a hash of the token is kept
            self.assertNotIn(made["tok"], json.dumps(con.execute("SELECT * FROM people").fetchall()))

    def test_bad_input_is_refused(self):
        far = (datetime.date.fromisoformat(TODAY) + datetime.timedelta(days=9)).isoformat()
        for kw in ({"days": 10}, {"days": True}, {"start": far}, {"start": "soon"}, {"mask": 1 << 14}, {"mask": -1},
                   {"mask": True}, {"mask": "5"}, {"name": ""}, {"name": "   "}, {"name": "a<b"}, {"name": "x" * 25}, {"name": 7},
                   {"days": 7, "mask": 1 << 7}, {"days": 21}, {"days": 28, "mask": 1 << 28}, {"days": 28, "no": 1 << 28}, {"no": 1 << 14}, {"no": -1}, {"no": True}, {"no": "2"}, {"mask": 5, "no": 4}, {"slug": "short"}, {"slug": "abc/def123"}, {"slug": None}):
            app._hits.clear()
            self.assertEqual(self.create(**kw)[0], 400, kw)
        self.assertEqual(self.create(days=28, mask=1 << 27, no=1)[0], 201)  # the fourth week's last day
        self.assertEqual(self.call("POST", "/api/schedules", None, {"Content-Length": "9999"})[0], 413)
        self.assertEqual(self.json("GET", "/api/schedules/AAAAAAAAAA")[0], 404)
        self.assertEqual(self.json("POST", "/api/schedules/AAAAAAAAAA/rows", {"name": "Jo", "mask": 1})[0], 404)

    def test_old_database_gains_the_no_days(self):
        old = os.path.join(tempfile.mkdtemp(), "old.db")
        with sqlite3.connect(old) as con:
            con.execute("CREATE TABLE people(id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, name TEXT NOT NULL,"
                        " mask INTEGER NOT NULL, tok TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL)")
            con.execute("CREATE TABLE schedules(slug TEXT PRIMARY KEY, start TEXT NOT NULL, days INTEGER NOT NULL, created INTEGER NOT NULL)")
            con.execute("INSERT INTO schedules(slug,start,days,created) VALUES('x', ?, 14, 0)", (TODAY,))
            con.execute("INSERT INTO people(slug,name,mask,tok,created,updated) VALUES('x','x',1,'t',0,0)")
        keep, app.DB_PATH = app.DB_PATH, old
        try:
            app.init_db()
            app.init_db()  # twice: the second finds the column already there
        finally:
            app.DB_PATH = keep
        with sqlite3.connect(old) as con:
            self.assertEqual(con.execute("SELECT mask, nomask FROM people").fetchall(), [(1, 0)])
            self.assertEqual(con.execute("SELECT days FROM schedules").fetchall(), [(28,)])  # two weeks grew to four

    def test_names_are_normalised_like_the_client(self):
        self.assertEqual(app.clean_name("  Mary \t  Ann "), "Mary Ann")
        self.assertEqual(app.clean_name("Ｍａｒｙ"), "Mary")
        self.assertEqual(app.clean_name("José Д あ x_9 #1!"), "José Д あ x_9 #1!")
        self.assertEqual(app.clean_name("a b " * 12), ("a b " * 12).strip())   # spaces don't count toward 24
        self.assertIsNone(app.clean_name("ab" * 13))

    def test_expired_schedules_vanish(self):
        old = (datetime.date.fromisoformat(TODAY) - datetime.timedelta(days=44)).isoformat()  # last day 31 days ago
        with sqlite3.connect(app.DB_PATH) as con:
            con.execute("INSERT INTO schedules(slug,start,days,created) VALUES('OLDOLDOLD1', ?, 14, 0)", (old,))
            con.execute("INSERT INTO people(slug,name,mask,tok,created,updated) VALUES('OLDOLDOLD1','x',1,'t',0,0)")
        self.assertEqual(self.json("GET", "/api/schedules/OLDOLDOLD1")[0], 404)
        self.create()
        with sqlite3.connect(app.DB_PATH) as con:
            self.assertEqual(con.execute("SELECT COUNT(*) FROM people WHERE slug='OLDOLDOLD1'").fetchone()[0], 0)

    def test_full_schedule_and_cross_site(self):
        _, made = self.create()
        rows = "/api/schedules/%s/rows" % made["slug"]
        old, app.MAX_PEOPLE = app.MAX_PEOPLE, 2
        try:
            self.assertEqual(self.json("POST", rows, {"name": "B", "mask": 1})[0], 201)
            self.assertEqual(self.json("POST", rows, {"name": "C", "mask": 1})[0], 409)
        finally:
            app.MAX_PEOPLE = old
        self.assertEqual(self.json("POST", rows, {"name": "D", "mask": 1}, {"Sec-Fetch-Site": "cross-site"})[0], 403)

    def test_fuse(self):
        _, made = self.create()
        one = "/api/schedules/%s" % made["slug"]
        _, other = self.json("POST", one + "/rows", {"name": "B", "mask": 1})
        self.assertEqual(self.json("GET", one)[1]["fuse"], 0)
        self.assertEqual(self.json("PUT", one, {"fuse": 59}, {"Edit-Token": other["tok"]})[0], 403)  # only the maker
        self.assertEqual(self.json("PUT", one, {"fuse": 60}, {"Edit-Token": made["tok"]})[0], 400)
        self.assertEqual(self.json("PUT", one, {"fuse": 86400}, {"Edit-Token": made["tok"]}), (200, {"left": 86400}))
        got = self.json("GET", one)[1]
        self.assertEqual(got["fuse"], 86400)
        self.assertTrue(86398 <= got["left"] <= 86400)
        self.assertEqual(self.json("PUT", one, {"fuse": 0}, {"Edit-Token": made["tok"]}), (200, {"left": None}))
        self.assertEqual(self.json("GET", one)[1]["left"], None)
        with sqlite3.connect(app.DB_PATH) as con:  # a fuse that has run out: the schedule is gone
            con.execute("UPDATE schedules SET fuse=59, doom=? WHERE slug=?", (int(time.time()) - 1, made["slug"]))
        self.assertEqual(self.call("GET", one)[0], 404)

    def test_title_and_alias(self):
        _, made = self.create()
        one, tok = "/api/schedules/%s" % made["slug"], {"Edit-Token": made["tok"]}
        _, other = self.json("POST", one + "/rows", {"name": "B", "mask": 1})
        self.assertEqual(self.json("PUT", one, {"title": "Team Dinner"}, {"Edit-Token": other["tok"]})[0], 403)  # only the maker
        self.assertEqual(self.json("PUT", one, {"title": "x" * 41}, tok)[0], 400)
        self.assertEqual(self.json("PUT", one, {"title": "  Team   Dinner "}, tok), (200, {}))
        self.assertEqual(self.json("PUT", one, {"alias": "Team Dinner"}, tok)[0], 400)  # letters, digits and dashes only
        self.assertEqual(self.json("PUT", one, {"alias": "Team-Dinner"}, tok), (200, {"alias": "Team-Dinner"}))
        got = self.json("GET", "/api/schedules/team-dinner")[1]  # read by name-address, any case
        self.assertEqual((got["slug"], got["title"], got["alias"]), (made["slug"], "Team Dinner", "Team-Dinner"))
        self.assertEqual(self.call("GET", "/s/Team-Dinner")[0], 200)  # the page itself
        _, second = self.create()
        self.assertEqual(self.json("PUT", "/api/schedules/" + second["slug"], {"alias": "TEAM-DINNER"}, {"Edit-Token": second["tok"]})[0], 409)
        self.assertEqual(self.json("PUT", "/api/schedules/" + second["slug"], {"alias": made["slug"]}, {"Edit-Token": second["tok"]})[0], 409)
        self.assertEqual(self.json("PUT", one, {"alias": None, "title": ""}, tok), (200, {"alias": None}))
        got = self.json("GET", one)[1]
        self.assertEqual((got["title"], got["alias"]), ("", None))
        self.assertEqual(self.call("GET", "/api/schedules/Team-Dinner")[0], 404)

    def test_destroy(self):
        _, made = self.create()
        one = "/api/schedules/%s" % made["slug"]
        _, other = self.json("POST", one + "/rows", {"name": "B", "mask": 1})
        self.assertEqual(self.json("DELETE", one, None, {"Edit-Token": other["tok"]})[0], 403)  # only the maker
        self.assertEqual(self.json("DELETE", one, None, {"Edit-Token": made["tok"]}), (200, {"ok": True}))
        self.assertEqual(self.call("GET", one)[0], 404)
        with sqlite3.connect(app.DB_PATH) as con:  # every row went with it
            self.assertEqual(con.execute("SELECT COUNT(*) FROM people WHERE slug=?", (made["slug"],)).fetchone()[0], 0)
        self.assertEqual(self.json("DELETE", one, None, {"Edit-Token": made["tok"]})[0], 404)

    def test_one_row_per_wheel_name(self):
        js = (Path(__file__).parent.parent / "site" / "app.js").read_text(encoding="utf-8")
        names = re.findall(r"'([^']+)'", re.search(r"const NAMES = \[(.*?)\];", js, re.S)[1])
        self.assertEqual(len(set(names)), app.MAX_PEOPLE)

    def test_rate_limit(self):
        n, per = app.LIMITS["create"]
        self.assertTrue(all(app.allow("create", "1.2.3.4", 0) for _ in range(n)))
        self.assertFalse(app.allow("create", "1.2.3.4", 1))
        self.assertTrue(app.allow("create", "1.2.3.4", per + 1))

    def test_pages_and_health(self):
        for p in ("/", "/s/AbCdE12345", "/palette"):
            code, h, body = self.call("GET", p)
            self.assertEqual(code, 200, p)
            self.assertIn(b"app.js", body)
            self.assertIn("font-src 'none'", h["Content-Security-Policy"])
        self.assertEqual(self.call("GET", "/app.js")[1]["Content-Type"], "text/javascript")
        self.assertEqual(self.call("GET", "/s/no_such.page")[0], 404)  # a name-address is letters, digits and dashes
        code, h = self.json("GET", "/health")
        self.assertEqual((code, h["ok"]), (200, True))


    def test_page_errors_are_logged_without_private_details(self):
        report = {"kind": "error", "msg": "bad /s/AbCdE12345 and /api/schedules/Team-Dinner/rows\nnext line" + "x" * 400,
                  "at": "http://h/app.js:10:3", "app": True, "name": "Mary", "tok": "secret", "title": "Trip"}
        with self.assertLogs("freethismonth", "WARNING") as seen:
            self.assertEqual(self.call("POST", "/api/log", report)[0], 200)
        line = seen.output[0]
        for private in ("AbCdE12345", "Team-Dinner", "Mary", "secret", "Trip", "127.0.0.1", "\n"):
            self.assertNotIn(private, line)
        logged = json.loads(line.split("page error ", 1)[1])
        self.assertEqual(sorted(logged), ["app", "at", "kind", "msg", "v"])
        self.assertEqual(logged["msg"][:44], "bad /s/~ and /api/schedules/~/rows next line")
        self.assertEqual(len(logged["msg"]), app.REPORT["msg"])
        self.assertEqual(self.call("POST", "/api/log", report, {"Sec-Fetch-Site": "cross-site"})[0], 403)
        self.assertEqual(self.call("POST", "/api/log", ["not", "an", "object"])[0], 400)
        app._hits.clear()
        with self.assertLogs("freethismonth", "WARNING"):
            codes = [self.call("POST", "/api/log", {"kind": "error"})[0] for _ in range(app.LIMITS["log"][0] + 1)]
        self.assertEqual(codes[-2:], [200, 429])

    def test_a_failing_write_is_logged_and_answered(self):
        real = app.Handler.w_create
        app.Handler.w_create = lambda self, obj: 1 / 0
        try:
            with self.assertLogs("freethismonth", "ERROR") as seen:
                code, body = self.create()
        finally:
            app.Handler.w_create = real
        self.assertEqual((code, body), (500, {"error": "server error"}))
        self.assertIn("create failed", seen.output[0])
        self.assertIn("ZeroDivisionError", seen.output[0])

    def test_qa_page_only_in_qa_mode(self):
        self.assertFalse(app.QA)
        self.assertEqual(self.call("GET", "/qa")[0], 404)
        self.assertEqual(self.call("GET", "/qa.js")[0], 404)
        self.assertEqual(self.call("GET", "/")[1]["X-Frame-Options"], "DENY")

    def test_whole_numbers_and_no_trailing_newline(self):
        self.assertEqual(self.create(days=28.0)[0], 400)  # 28.0 == 28, but it is not a length
        self.assertEqual(self.create(slug="ZZZZZZZZZZ\n")[0], 400)  # $ would let the newline through
        _, made = self.create()
        one, tok = "/api/schedules/%s" % made["slug"], {"Edit-Token": made["tok"]}
        self.assertEqual(self.json("PUT", one, {"fuse": 59.0}, tok)[0], 400)
        self.assertEqual(self.json("PUT", one, {"alias": "Team\n"}, tok)[0], 400)

    def test_writes_are_json_only(self):  # a page elsewhere can send text/plain without asking first; JSON it can't
        code, _, _ = self.call("POST", "/api/schedules", {"slug": "TextPlain1", "start": TODAY, "days": 28, "name": "M", "mask": 1},
                               {"Content-Type": "text/plain"})
        self.assertEqual(code, 415)

    def test_the_maker_passes_to_the_next_row(self):
        _, made = self.create()
        one = "/api/schedules/%s" % made["slug"]
        _, second = self.json("POST", one + "/rows", {"name": "B", "mask": 1})
        _, third = self.json("POST", one + "/rows", {"name": "C", "mask": 1})
        leave = lambda r: self.assertEqual(self.json("DELETE", "%s/rows/%d" % (one, r["id"]), None, {"Edit-Token": r["tok"]})[0], 200)
        leave(second)  # not the maker: nothing moves
        self.assertEqual(self.json("GET", one)[1]["maker"], made["id"])
        leave(made)
        self.assertEqual(self.json("GET", one)[1]["maker"], third["id"])
        self.assertEqual(self.json("PUT", one, {"fuse": 59}, {"Edit-Token": made["tok"]})[0], 403)
        self.assertEqual(self.json("PUT", one, {"fuse": 59}, {"Edit-Token": third["tok"]})[0], 200)
        leave(third)
        self.assertIsNone(self.json("GET", one)[1]["maker"])  # everyone left
        _, fourth = self.json("POST", one + "/rows", {"name": "D", "mask": 1})
        self.assertEqual(self.json("GET", one)[1]["maker"], fourth["id"])  # the next to join
        self.assertEqual(self.json("DELETE", one, None, {"Edit-Token": fourth["tok"]})[0], 200)

    def test_old_schedules_get_their_maker(self):
        _, made = self.create()
        _, gone = self.create(slug="MakerLeft1")
        _, second = self.json("POST", "/api/schedules/MakerLeft1/rows", {"name": "B", "mask": 1})
        with sqlite3.connect(app.DB_PATH) as con:
            con.execute("DELETE FROM people WHERE id=?", (gone["id"],))  # its maker left before makers were handed on
            con.execute("ALTER TABLE schedules DROP COLUMN maker")
        app.init_db()
        app.init_db()  # and again: nothing changes
        self.assertEqual(self.json("GET", "/api/schedules/" + made["slug"])[1]["maker"], made["id"])
        self.assertEqual(self.json("GET", "/api/schedules/MakerLeft1")[1]["maker"], second["id"])

    def test_a_retry_finds_the_row_it_made(self):
        tok = "t" * 32
        code, made = self.create(slug="RetryMe123", tok=tok)
        self.assertEqual((code, made["tok"]), (201, tok))
        code, again = self.create(slug="RetryMe123", tok=tok, mask=3)  # the first answer was lost
        self.assertEqual((code, again["id"]), (201, made["id"]))
        self.assertEqual(self.create(slug="RetryMe123", tok="u" * 32)[0], 409)  # someone else's token: taken
        self.assertEqual(self.create(slug="RetryMe123")[0], 409)
        one = "/api/schedules/RetryMe123"
        _, joined = self.json("POST", one + "/rows", {"name": "B", "mask": 1, "tok": "j" * 32})
        _, rejoined = self.json("POST", one + "/rows", {"name": "B", "mask": 2, "tok": "j" * 32})
        self.assertEqual(rejoined["id"], joined["id"])
        rows = self.json("GET", one)[1]["rows"]
        self.assertEqual([(r["name"], r["mask"]) for r in rows], [("Mary", 3), ("B", 2)])  # one row each, the latest marks
        self.assertNotEqual(self.json("POST", one + "/rows", {"name": "C", "mask": 1, "tok": "short"})[1]["tok"], "short")

    def test_a_write_clears_out_what_has_run_out(self):
        _, dead = self.create()
        _, live = self.create()
        with sqlite3.connect(app.DB_PATH) as con:
            con.execute("UPDATE schedules SET fuse=59, doom=? WHERE slug=?", (int(time.time()) - 1, dead["slug"]))
        app._tidied = float("-inf")
        self.json("PUT", "/api/schedules/%s/rows/%d" % (live["slug"], live["id"]), {"name": "M", "mask": 1}, {"Edit-Token": live["tok"]})
        with sqlite3.connect(app.DB_PATH) as con:  # deleted, not just hidden: the names and days with it
            self.assertEqual(con.execute("SELECT COUNT(*) FROM people WHERE slug=?", (dead["slug"],)).fetchone()[0], 0)

    def test_a_failing_read_is_logged_and_answered(self):
        _, made = self.create()
        real = app.db

        def broken(write=False):
            raise sqlite3.OperationalError("database is locked")
        app.db = broken
        try:
            with self.assertLogs("freethismonth", "ERROR") as seen:
                code, body = self.json("GET", "/api/schedules/" + made["slug"])
        finally:
            app.db = real
        self.assertEqual((code, body), (500, {"error": "server error"}))
        self.assertIn("read failed", seen.output[0])

    def test_rate_limits_hold_when_the_table_is_full(self):
        self.assertEqual(app.client("2001:db8:1:2:aaaa::1"), app.client("2001:db8:1:2:bbbb::9"))  # one /64, one count
        self.assertNotEqual(app.client("2001:db8:1:3::1"), app.client("2001:db8:1:2::1"))
        self.assertEqual(app.client("::ffff:1.2.3.4"), "::ffff:1.2.3.4")  # IPv4 in IPv6 clothing stays itself
        self.assertEqual(app.client("10.0.0.1"), "10.0.0.1")
        for i in range(20001):  # a flood of addresses, all busy
            app._hits[("read", "f%d" % i)].append(0)
        self.assertTrue(app.allow("read", "newcomer", 1))  # a new visitor still gets in
        self.assertLessEqual(len(app._hits), 20001)

    def test_letters_nfkc_splits_are_kept(self):  # Thai and Lao 'am' become a letter and a mark
        self.assertEqual(app.clean_name("คำ"), unicodedata.normalize("NFKC", "คำ"))
        self.assertIsNotNone(app.clean_title("ลำไย party"))
        self.assertIsNone(app.clean_name("\u0301"))  # a mark alone is no name

    def test_a_dead_schedule_asked_for_is_deleted(self):
        _, made = self.create()
        con = sqlite3.connect(app.DB_PATH)
        with con:
            con.execute("UPDATE schedules SET fuse=59, doom=? WHERE slug=?", (int(time.time()) - 1, made["slug"]))
        self.assertEqual(self.json("GET", "/api/schedules/" + made["slug"])[0], 404)
        self.assertEqual(con.execute("SELECT COUNT(*) FROM people WHERE slug=?", (made["slug"],)).fetchone()[0], 0)
        con.close()

    def test_head_and_odd_requests(self):
        for p in ("/", "/s/AbCdE12345", "/health", "/app.js"):
            code, _, body = self.call("HEAD", p)
            self.assertEqual((code, body), (200, b""), p)
        self.assertEqual(self.call("GET", "/%00")[0], 404)
        for line in (b"GARBAGE", b"GET http://[ HTTP/1.1", b"GET / HTTP/9.9"):
            with self.assertNoLogs("freethismonth", "ERROR"), socket.create_connection(self.srv.server_address[:2]) as c:
                c.sendall(line + b"\r\n\r\n")
                got = b"".join(iter(lambda: c.recv(4096), b""))
            self.assertIn(b"Error response", got, line)

    def test_a_rolled_back_file_is_sent_again(self):
        _, h, _ = self.call("GET", "/app.js")
        self.assertEqual(self.call("GET", "/app.js", headers={"If-Modified-Since": h["Last-Modified"]})[0], 304)
        later = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=1)  # the browser's copy is newer: a rollback
        self.assertEqual(self.call("GET", "/app.js", headers={"If-Modified-Since": later.strftime("%a, %d %b %Y %H:%M:%S GMT")})[0], 200)

if __name__ == "__main__":
    unittest.main()
