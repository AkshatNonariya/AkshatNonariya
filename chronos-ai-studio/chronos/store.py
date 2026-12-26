"""SQLite checkpoint store with atomic optimistic transitions."""
import json
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path

def stamp():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")

class Conflict(Exception):
    pass

class NotFound(Exception):
    pass

class Store:
    def __init__(self, root: Path):
        self.root = root
        root.mkdir(parents=True, exist_ok=True)
        self.db = root / "studio.sqlite"
        with self.connect() as c:
            c.execute("PRAGMA journal_mode=WAL")
            c.execute("CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, status TEXT NOT NULL, rev INTEGER NOT NULL, payload TEXT NOT NULL, updated TEXT NOT NULL)")

    def connect(self):
        c = sqlite3.connect(self.db, timeout=20)
        c.row_factory = sqlite3.Row
        return c

    def create(self, brief):
        pid = uuid.uuid4().hex
        data = {"brief": brief, "agents": [], "approvals": [], "created": stamp(), "error": None}
        with self.connect() as c:
            c.execute("INSERT INTO projects VALUES (?, ?, ?, ?, ?)", (pid,"draft",0,json.dumps(data),stamp()))
        self.directory(pid).mkdir(parents=True)
        return self.get(pid)

    @staticmethod
    def decode(row):
        if not row:
            raise NotFound("Project not found")
        return {"id":row["id"], "status":row["status"], "revision":row["rev"], "updated":row["updated"], **json.loads(row["payload"])}

    def get(self, pid):
        with self.connect() as c:
            return self.decode(c.execute("SELECT * FROM projects WHERE id=?",(pid,)).fetchone())

    def list(self):
        with self.connect() as c:
            return [self.decode(r) for r in c.execute("SELECT * FROM projects ORDER BY updated DESC").fetchall()]

    def directory(self, pid):
        if len(pid)!=32 or any(x not in "0123456789abcdef" for x in pid):
            raise NotFound("Project not found")
        return self.root / "projects" / pid

    def change(self, pid, expected, new_status, patch, revision=None):
        with self.connect() as c:
            c.execute("BEGIN IMMEDIATE")
            row = c.execute("SELECT * FROM projects WHERE id=?", (pid,)).fetchone()
            current = self.decode(row)
            if current["status"] not in set(expected) or (revision is not None and current["revision"] != revision):
                raise Conflict("Project state changed. Refresh and try again.")
            payload = json.loads(row["payload"])
            payload.update(patch)
            c.execute("UPDATE projects SET status=?, rev=?, payload=?, updated=? WHERE id=?",
                (new_status, current["revision"]+1,json.dumps(payload),stamp(),pid))
        return self.get(pid)
