import datetime
import json
import os
import re
import random
import sqlite3
import string
import tempfile
import threading
import time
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
        req = urllib.request.Request(self.base + path, method=method, headers=headers or {},
                                     data=None if obj is None else json.dumps(obj).encode())
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, r.headers, r.read()
        except urllib.error.HTTPError as e:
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
        self.assertEqual(got, {"slug": made["slug"], "start": TODAY, "days": 28, "fuse": 0, "left": None, "title": "", "alias": None, "rows": [{"id": made["id"], "name": "Mary", "mask": 5, "no": 0}]})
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


if __name__ == "__main__":
    unittest.main()
