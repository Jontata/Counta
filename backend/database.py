import os
import aiosqlite

DATABASE_PATH = os.environ.get("DATABASE_PATH", "data/counta.db")

SCHEMA = """
CREATE TABLE IF NOT EXISTS people (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    nickname TEXT,
    image_path TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    user_id TEXT DEFAULT NULL,
    sound_path TEXT DEFAULT NULL,
    phone TEXT DEFAULT NULL,
    is_guest INTEGER NOT NULL DEFAULT 0,
    host_id INTEGER REFERENCES people(id) DEFAULT NULL
);

CREATE TABLE IF NOT EXISTS billing_resets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reset_at TEXT NOT NULL DEFAULT (datetime('now')),
    snapshot_json TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    price REAL NOT NULL DEFAULT 0.0,
    icon TEXT NOT NULL DEFAULT '🥤',
    icon_path TEXT DEFAULT NULL,
    sound_path TEXT DEFAULT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS registrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id TEXT UNIQUE,
    person_id INTEGER NOT NULL REFERENCES people(id),
    item_id INTEGER NOT NULL REFERENCES items(id),
    quantity INTEGER NOT NULL DEFAULT 1,
    action_type TEXT NOT NULL CHECK(action_type IN ('add', 'remove')),
    original_event_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    client_timestamp TEXT
);

CREATE INDEX IF NOT EXISTS idx_registrations_person ON registrations(person_id);
CREATE INDEX IF NOT EXISTS idx_registrations_created ON registrations(created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_registrations_event_id ON registrations(event_id) WHERE event_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS person_item_sounds (
    person_id INTEGER NOT NULL REFERENCES people(id),
    item_id INTEGER NOT NULL REFERENCES items(id),
    sound_path TEXT NOT NULL,
    PRIMARY KEY (person_id, item_id)
);
"""


async def get_db() -> aiosqlite.Connection:
    db = await aiosqlite.connect(DATABASE_PATH)
    db.row_factory = aiosqlite.Row
    await db.execute("PRAGMA journal_mode=WAL")
    await db.execute("PRAGMA foreign_keys=ON")
    return db


_MIGRATIONS = []


async def init_db():
    os.makedirs(os.path.dirname(DATABASE_PATH) or ".", exist_ok=True)
    db = await get_db()
    try:
        await db.executescript(SCHEMA)
        for migration in _MIGRATIONS:
            try:
                await db.execute(migration)
                await db.commit()
            except Exception:
                pass  # Column already exists
        # Seed if empty
        cursor = await db.execute("SELECT COUNT(*) FROM people")
        row = await cursor.fetchone()
        if row[0] == 0:
            from backend.seed import seed_defaults
            await seed_defaults(db)
        # Ensure default settings exist
        await db.execute(
            "INSERT OR IGNORE INTO app_settings(key, value) VALUES ('pin', '')"
        )
        await db.execute(
            "INSERT OR IGNORE INTO app_settings(key, value) VALUES ('admin_password', '')"
        )
        await db.commit()
    finally:
        await db.close()
