"""Local Desk Duel server. Python 3 standard library only."""
import argparse
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import sys
import time
import webbrowser
from contextlib import contextmanager
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parents[1]))
from classroom_game_platform import forward_platform
DATA = ROOT / ".deskduel"
DATA.mkdir(exist_ok=True)
DB = DATA / "game.sqlite3"
ADMIN_PASSWORD = os.environ.get("DESK_DUEL_ADMIN_PASSWORD") or secrets.token_urlsafe(15)


@contextmanager
def connect():
    db = sqlite3.connect(DB, timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    try:
        with db:
            yield db
    finally:
        db.close()


def initialize():
    with connect() as db:
        db.executescript("""
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS users(
          id INTEGER PRIMARY KEY, name TEXT NOT NULL, points INTEGER NOT NULL DEFAULT 10
          CHECK(points BETWEEN 0 AND 10), created INTEGER NOT NULL, shots INTEGER NOT NULL DEFAULT 0,
          ads INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS sessions(
          token TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id), role TEXT NOT NULL,
          expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS ads(
          id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL, duration INTEGER NOT NULL,
          title TEXT NOT NULL, body TEXT NOT NULL);
        INSERT OR IGNORE INTO ads VALUES(1,1,8,'Classroom sponsor','Practice makes perfect. Enjoy your next flick!');
        CREATE TABLE IF NOT EXISTS rewards(
          token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
          ready INTEGER NOT NULL, expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS matches(
          id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), mode TEXT NOT NULL,
          started INTEGER NOT NULL, ended INTEGER, result TEXT, score0 INTEGER, score1 INTEGER);
        CREATE TABLE IF NOT EXISTS local_guests(
          owner_id INTEGER PRIMARY KEY REFERENCES users(id), user_id INTEGER UNIQUE REFERENCES users(id));
        """)
        if "flicker_points" not in {r["name"] for r in db.execute("PRAGMA table_info(users)")}:
            db.execute("ALTER TABLE users ADD COLUMN flicker_points INTEGER NOT NULL DEFAULT 15 CHECK(flicker_points BETWEEN 0 AND 15)")


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def valid_name(value):
    if not isinstance(value, str):
        raise ValueError("Enter a player name.")
    value = "".join(c for c in value.strip() if c.isprintable())[:16]
    if not value:
        raise ValueError("Enter a player name.")
    return value


def ad_config(db):
    return dict(db.execute("SELECT enabled,duration,title,body FROM ads WHERE id=1").fetchone())


class Handler(BaseHTTPRequestHandler):
    server_version = "DeskDuel/1"

    def log_message(self, fmt, *args):
        if not self.path.startswith("/api/"):
            super().log_message(fmt, *args)

    def respond(self, status, data, cookie=None):
        raw = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def token(self, role):
        try:
            c = SimpleCookie(self.headers.get("Cookie", ""))
            return c["dd_" + role].value if "dd_" + role in c else ""
        except Exception:
            return ""

    def session(self, db, role):
        token = self.token(role)
        if not token:
            return None
        return db.execute("SELECT * FROM sessions WHERE token=? AND role=? AND expires>?",
                          (digest(token), role, int(time.time()))).fetchone()

    def new_session(self, db, role, user_id=None):
        token = secrets.token_urlsafe(32)
        age = 86400 * 30 if role == "user" else 3600
        db.execute("INSERT INTO sessions VALUES(?,?,?,?)",
                   (digest(token), user_id, role, int(time.time()) + age))
        return f"dd_{role}={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age={age}"

    def safe_host(self):
        host = self.headers.get("Host", "").split(":")[0].lower()
        if host not in ("localhost", "127.0.0.1"):
            return False
        origin = self.headers.get("Origin")
        return not origin or urlparse(origin).netloc == self.headers.get("Host")

    def do_GET(self):
        if not self.safe_host():
            return self.respond(403, {"error": "Local access only."})
        if forward_platform(self): return
        path = urlparse(self.path).path
        if path == "/platform.js":
            raw = (ROOT / "platform.js").read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/javascript; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
            return
        if path == "/admin" or path.startswith("/api/admin/"):
            return self.respond(404, {"error": "Not found."})
        if path in ("/", "/DeskDuel.html"):
            file = ROOT / "DeskDuel.html"
            raw = file.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(raw)
            return
        with connect() as db:
            if path == "/api/session":
                s = self.session(db, "user")
                user = db.execute("SELECT id,name,flicker_points AS points FROM users WHERE id=?", (s["user_id"],)).fetchone() if s else None
                return self.respond(200, {"user": dict(user) if user else None, "ad": ad_config(db)})
            if path == "/api/admin/stats":
                if not self.session(db, "admin"):
                    return self.respond(401, {"error": "Admin sign-in required."})
                users = [dict(r) for r in db.execute(
                    "SELECT id,name,flicker_points AS points,shots,ads,created FROM users ORDER BY id DESC LIMIT 500")]
                stats = dict(db.execute("""SELECT COUNT(*) AS matches,
                  COALESCE(SUM(CASE WHEN ended IS NOT NULL THEN 1 ELSE 0 END),0) AS completed
                  FROM matches""").fetchone())
                stats.update(dict(db.execute("SELECT COUNT(*) AS users,COALESCE(SUM(shots),0) AS shots,COALESCE(SUM(ads),0) AS ads FROM users").fetchone()))
                return self.respond(200, {"users": users, "stats": stats, "ad": ad_config(db)})
        self.respond(404, {"error": "Not found."})

    def do_POST(self):
        if self.safe_host() and forward_platform(self): return
        if not self.safe_host() or self.headers.get("Content-Type", "").split(";")[0] != "application/json":
            return self.respond(403, {"error": "Invalid request."})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 8192:
                raise ValueError("Invalid request size.")
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise ValueError("Invalid request.")
            with connect() as db:
                db.execute("BEGIN IMMEDIATE")
                path = urlparse(self.path).path
                if path == "/api/register":
                    existing = self.session(db, "user")
                    if existing:
                        return self.respond(409, {"error": "This browser is already registered."})
                    name = valid_name(data.get("name"))
                    uid = db.execute("INSERT INTO users(name,created) VALUES(?,?)", (name, int(time.time()))).lastrowid
                    cookie = self.new_session(db, "user", uid)
                    db.commit()
                    return self.respond(200, {"user": {"id": uid, "name": name, "points": 15}}, cookie)
                if path.startswith("/api/admin/"):
                    return self.respond(404, {"error": "Not found."})
                session = self.session(db, "user")
                if not session:
                    return self.respond(401, {"error": "Register a player first."})
                uid = session["user_id"]
                if path == "/api/name":
                    name = valid_name(data.get("name"))
                    db.execute("UPDATE users SET name=? WHERE id=?", (name, uid))
                    db.commit()
                    return self.respond(200, {"name": name})
                if path == "/api/guest":
                    name = valid_name(data.get("name"))
                    guest = db.execute("SELECT user_id FROM local_guests WHERE owner_id=?", (uid,)).fetchone()
                    if guest:
                        db.execute("UPDATE users SET name=? WHERE id=?", (name, guest[0]))
                    else:
                        gid = db.execute("INSERT INTO users(name,created) VALUES(?,?)", (name, int(time.time()))).lastrowid
                        db.execute("INSERT INTO local_guests VALUES(?,?)", (uid, gid))
                    db.commit()
                    return self.respond(200, {"name": name})
                if path == "/api/shot":
                    updated = db.execute("UPDATE users SET flicker_points=flicker_points-1,shots=shots+1 WHERE id=? AND flicker_points>0", (uid,))
                    if not updated.rowcount:
                        return self.respond(409, {"error": "No flicker points left."})
                    points = db.execute("SELECT flicker_points FROM users WHERE id=?", (uid,)).fetchone()[0]
                    db.commit()
                    return self.respond(200, {"points": points})
                if path == "/api/reward/claim":
                    points = db.execute("SELECT flicker_points FROM users WHERE id=?", (uid,)).fetchone()[0]
                    if points >= 4: raise ValueError("Reward unavailable.")
                    import urllib.request
                    request = urllib.request.Request(os.environ.get("CLASSROOM_PLATFORM_URL", "http://127.0.0.1:8082") + "/api/reward/consume",
                        data=json.dumps({"game":"desk-duel","receipt":data.get("receipt")}).encode(),
                        headers={"Content-Type":"application/json"}, method="POST")
                    try:
                        with urllib.request.urlopen(request, timeout=5) as response: response.read()
                    except OSError:
                        raise ValueError("Reward could not be verified.")
                    db.execute("UPDATE users SET flicker_points=MIN(15,flicker_points+5),ads=ads+1 WHERE id=?", (uid,))
                    points = db.execute("SELECT flicker_points FROM users WHERE id=?", (uid,)).fetchone()[0]
                    db.commit()
                    return self.respond(200, {"points":points})
                if path == "/api/match/start":
                    mode = data.get("mode")
                    if mode not in ("campaign", "practice", "local"):
                        raise ValueError("Invalid match mode.")
                    mid = secrets.token_urlsafe(18)
                    db.execute("INSERT INTO matches(id,user_id,mode,started) VALUES(?,?,?,?)", (mid, uid, mode, int(time.time())))
                    db.execute("UPDATE users SET flicker_points=15 WHERE id=?", (uid,))
                    db.commit()
                    return self.respond(200, {"id": mid, "points": 15})
                if path == "/api/match/end":
                    result = data.get("result")
                    if result not in ("win", "loss", "tie", "abandoned"):
                        raise ValueError("Invalid result.")
                    a, b = int(data.get("score0", 0)), int(data.get("score1", 0))
                    if not (0 <= a <= 1000000 and 0 <= b <= 1000000):
                        raise ValueError("Invalid score.")
                    db.execute("UPDATE matches SET ended=?,result=?,score0=?,score1=? WHERE id=? AND user_id=? AND ended IS NULL",
                               (int(time.time()), result, a, b, str(data.get("id", "")), uid))
                    db.commit()
                    return self.respond(200, {"ok": True})
                return self.respond(404, {"error": "Not found."})
        except (ValueError, TypeError, json.JSONDecodeError) as exc:
            return self.respond(400, {"error": str(exc) or "Invalid request."})
        except sqlite3.Error:
            return self.respond(500, {"error": "Database error."})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    initialize()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    url = f"http://127.0.0.1:{args.port}/"
    print(f"Game: {url}", flush=True)
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()


if __name__ == "__main__":
    main()
