"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

// SQLite is the local-development database. All SQL is isolated in this layer
// and server/app.js so the production move to PostgreSQL does not require a
// UI rewrite. Do not use this file as a claim of production-scale storage.
function openDatabase(dbPath) {
  if (dbPath !== ":memory:") fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;");
  db.exec(`
  CREATE TABLE IF NOT EXISTS users(
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL, display_name TEXT NOT NULL,
    avatar_url TEXT NOT NULL DEFAULT '', bio TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions(
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE, expires_at TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS follows(
    follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    followed_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL, PRIMARY KEY(follower_id,followed_id),
    CHECK(follower_id<>followed_id)
  );
  CREATE TABLE IF NOT EXISTS rooms(
    id TEXT PRIMARY KEY, owner_id TEXT NOT NULL UNIQUE REFERENCES users(id),
    name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '', background_url TEXT NOT NULL DEFAULT '',
    privacy TEXT NOT NULL CHECK(privacy IN ('public','private')),
    password_hash TEXT, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','closed')),
    seat_count INTEGER NOT NULL DEFAULT 10 CHECK(seat_count BETWEEN 1 AND 20),
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS room_roles(
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role='supervisor'), created_at TEXT NOT NULL,
    PRIMARY KEY(room_id,user_id)
  );
  CREATE TABLE IF NOT EXISTS room_members(
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    present INTEGER NOT NULL DEFAULT 0, admin_muted INTEGER NOT NULL DEFAULT 0,
    mic_state TEXT NOT NULL DEFAULT 'off' CHECK(mic_state IN ('off','on','muted')),
    joined_at TEXT, last_seen_at TEXT, PRIMARY KEY(room_id,user_id)
  );
  CREATE TABLE IF NOT EXISTS seats(
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    seat_no INTEGER NOT NULL, user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    locked INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(room_id,seat_no),
    UNIQUE(room_id,user_id)
  );
  CREATE TABLE IF NOT EXISTS seat_bans(
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_by TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,
    PRIMARY KEY(room_id,user_id)
  );
  CREATE TABLE IF NOT EXISTS room_bans(
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_by TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,
    PRIMARY KEY(room_id,user_id)
  );
  CREATE TABLE IF NOT EXISTS mic_requests(
    id TEXT PRIMARY KEY, room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','rejected','cancelled')),
    created_at TEXT NOT NULL, decided_at TEXT, decided_by TEXT
  );
  CREATE UNIQUE INDEX IF NOT EXISTS mic_one_pending ON mic_requests(room_id,user_id) WHERE status='pending';
  CREATE TABLE IF NOT EXISTS messages(
    id TEXT PRIMARY KEY, room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    kind TEXT NOT NULL DEFAULT 'user' CHECK(kind IN ('user','system')),
    body TEXT NOT NULL, created_at TEXT NOT NULL, deleted_at TEXT, deleted_by TEXT
  );
  CREATE TABLE IF NOT EXISTS gifts(
    id TEXT PRIMARY KEY, name TEXT NOT NULL, price INTEGER NOT NULL CHECK(price>0),
    asset_url TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS wallets(
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    balance INTEGER NOT NULL DEFAULT 0 CHECK(balance>=0), updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS gift_transactions(
    id TEXT PRIMARY KEY, sender_id TEXT NOT NULL REFERENCES users(id),
    room_id TEXT REFERENCES rooms(id), gift_id TEXT NOT NULL REFERENCES gifts(id),
    recipient_count INTEGER NOT NULL, total_price INTEGER NOT NULL,
    idempotency_key TEXT NOT NULL, created_at TEXT NOT NULL,
    UNIQUE(sender_id,idempotency_key)
  );
  CREATE TABLE IF NOT EXISTS ledger_entries(
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
    amount INTEGER NOT NULL, balance_after INTEGER NOT NULL,
    kind TEXT NOT NULL, reference_id TEXT, idempotency_key TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS notifications(
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
    data_json TEXT NOT NULL DEFAULT '{}', read_at TEXT, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS audit_logs(
    id TEXT PRIMARY KEY, room_id TEXT, actor_id TEXT, action TEXT NOT NULL,
    target_id TEXT, details_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_messages_room ON messages(room_id,created_at);
  CREATE INDEX IF NOT EXISTS idx_members_present ON room_members(room_id,present);
  CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id,created_at);
  CREATE INDEX IF NOT EXISTS idx_audit_room ON audit_logs(room_id,created_at);
  CREATE TABLE IF NOT EXISTS private_messages(
    id TEXT PRIMARY KEY,
    sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL, created_at TEXT NOT NULL, read_at TEXT,
    CHECK(sender_id<>recipient_id)
  );
  CREATE INDEX IF NOT EXISTS idx_private_pair ON private_messages(sender_id,recipient_id,created_at);
  CREATE INDEX IF NOT EXISTS idx_private_recipient ON private_messages(recipient_id,read_at,created_at);
  CREATE TABLE IF NOT EXISTS reports(
    id TEXT PRIMARY KEY, room_id TEXT REFERENCES rooms(id) ON DELETE SET NULL,
    reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','reviewed','dismissed')),
    created_at TEXT NOT NULL, reviewed_at TEXT, reviewed_by TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_reports_room ON reports(room_id,status,created_at);
  `);
  const gift = db.prepare("INSERT OR IGNORE INTO gifts(id,name,price,asset_url) VALUES(?,?,?,?)");
  gift.run("star-princess", "أميرة النجوم", 100, "");
  gift.run("golden-crown", "التاج الذهبي", 500, "");
  gift.run("dream-dragon", "تنين Dream", 2000, "");
  return db;
}
function transaction(db, fn) {
  db.exec("BEGIN IMMEDIATE");
  try { const result = fn(); db.exec("COMMIT"); return result; }
  catch (error) { try { db.exec("ROLLBACK"); } catch (_) {} throw error; }
}
module.exports = { openDatabase, transaction };
