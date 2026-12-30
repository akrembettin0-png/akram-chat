"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { openDatabase, transaction } = require("./db");

const ROOT = path.resolve(__dirname, "..");
const now = () => new Date().toISOString();
const id = (prefix) => `${prefix}_${crypto.randomUUID()}`;
const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}
function verifyPassword(password, stored) {
  if (!stored) return false;
  const [, salt, expected] = String(stored).split("$");
  if (!salt || !expected) return false;
  const actual = crypto.scryptSync(password, salt, 64);
  const wanted = Buffer.from(expected, "hex");
  return actual.length === wanted.length && crypto.timingSafeEqual(actual, wanted);
}
class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const fail = (status, code, message) => { throw new ApiError(status, code, message); };
const clean = (value, max = 500) => String(value ?? "").trim().slice(0, max);
function validUrl(value) { return !value || /^https?:\/\/[^\s]+$/i.test(value) || /^\/[^\s]*$/.test(value); }

function createApp(options = {}) {
  const dbPath = options.dbPath || process.env.DREAM_DB_PATH || path.join(__dirname, "data", "dream.sqlite");
  const db = openDatabase(dbPath);
  const clients = new Map(); // userId -> Set<ServerResponse> (SSE)
  const rate = new Map();
  const allowDevGrants = options.allowDevGrants ?? process.env.DREAM_ALLOW_DEV_GRANTS === "1";

  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  function audit(roomId, actorId, action, targetId = null, details = {}) {
    run("INSERT INTO audit_logs VALUES(?,?,?,?,?,?,?)", id("audit"), roomId, actorId, action, targetId, JSON.stringify(details), now());
  }
  function notify(userId, type, title, body = "", data = {}) {
    const item = { id: id("notif"), user_id: userId, type, title, body, data, created_at: now(), read_at: null };
    run("INSERT INTO notifications VALUES(?,?,?,?,?,?,?,?)", item.id, userId, type, title, body, JSON.stringify(data), null, item.created_at);
    sendToUser(userId, "notification", item);
    return item;
  }
  function sendToUser(userId, event, data) {
    for (const res of clients.get(userId) || []) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }
  function expirePresence(roomId = null) {
    const cutoff = new Date(Date.now() - 120000).toISOString();
    if (roomId) run("UPDATE room_members SET present=0,mic_state='off' WHERE room_id=? AND present=1 AND last_seen_at<?", roomId, cutoff);
    else run("UPDATE room_members SET present=0,mic_state='off' WHERE present=1 AND last_seen_at<?", cutoff);
  }
  function presentMembers(roomId) {
    expirePresence(roomId);
    return all(`SELECT m.*,u.display_name,u.avatar_url FROM room_members m JOIN users u ON u.id=m.user_id
      WHERE m.room_id=? AND m.present=1 ORDER BY m.joined_at`, roomId);
  }
  function broadcastRoom(roomId, event, data) {
    for (const member of presentMembers(roomId)) sendToUser(member.user_id, event, { roomId, ...data });
  }
  function publicUser(user) {
    return user && { id: user.id, email: user.email, displayName: user.display_name, avatarUrl: user.avatar_url, bio: user.bio, createdAt: user.created_at };
  }
  function roleOf(room, userId) {
    if (!room || !userId) return null;
    if (room.owner_id === userId) return "owner";
    return one("SELECT 1 x FROM room_roles WHERE room_id=? AND user_id=?", room.id, userId) ? "supervisor" : "member";
  }
  function roomView(room, userId = null) {
    if (!room) return null;
    const owner = one("SELECT id,display_name,avatar_url FROM users WHERE id=?", room.owner_id);
    const count = one("SELECT COUNT(*) c FROM room_members WHERE room_id=? AND present=1", room.id).c;
    return {
      id: room.id, ownerId: room.owner_id, owner: owner && { id: owner.id, displayName: owner.display_name, avatarUrl: owner.avatar_url },
      name: room.name, description: room.description, imageUrl: room.image_url, backgroundUrl: room.background_url,
      privacy: room.privacy, hasPassword: Boolean(room.password_hash), status: room.status, seatCount: room.seat_count,
      presentCount: count, myRole: userId ? roleOf(room, userId) : null, createdAt: room.created_at, updatedAt: room.updated_at
    };
  }
  function getRoom(roomId) { const room = one("SELECT * FROM rooms WHERE id=?", roomId); if (!room) fail(404, "room_not_found", "الغرفة غير موجودة"); return room; }
  function requirePresent(roomId, userId) {
    const member = one("SELECT * FROM room_members WHERE room_id=? AND user_id=? AND present=1", roomId, userId);
    if (!member) fail(403, "not_in_room", "يجب دخول الغرفة أولاً");
    return member;
  }
  function requireManager(room, userId) {
    const role = roleOf(room, userId);
    if (role !== "owner" && role !== "supervisor") fail(403, "forbidden", "ليست لديك صلاحية إدارة الغرفة");
    return role;
  }
  function assertCanModerate(room, actorId, targetId) {
    const actorRole = requireManager(room, actorId);
    const targetRole = roleOf(room, targetId);
    if (targetId === actorId) fail(400, "self_action", "لا يمكنك تنفيذ هذا الإجراء على نفسك");
    if (targetRole === "owner") fail(403, "owner_protected", "لا يمكن المساس بمالك الغرفة");
    if (actorRole === "supervisor" && targetRole === "supervisor") fail(403, "supervisor_protected", "لا يستطيع المشرف المساس بمشرف آخر");
    return actorRole;
  }
  function systemMessage(roomId, body) {
    const msg = { id: id("msg"), room_id: roomId, user_id: null, kind: "system", body, created_at: now() };
    run("INSERT INTO messages(id,room_id,user_id,kind,body,created_at) VALUES(?,?,?,?,?,?)", msg.id, roomId, null, "system", body, msg.created_at);
    broadcastRoom(roomId, "message", { message: messageView(msg) });
    return msg;
  }
  function messageView(row) {
    const user = row.user_id ? one("SELECT id,display_name,avatar_url FROM users WHERE id=?", row.user_id) : null;
    return { id: row.id, roomId: row.room_id, kind: row.kind, body: row.deleted_at ? "" : row.body,
      deleted: Boolean(row.deleted_at), createdAt: row.created_at,
      sender: user && { id: user.id, displayName: user.display_name, avatarUrl: user.avatar_url } };
  }
  function roomState(room, userId) {
    const members = presentMembers(room.id).map((m) => ({
      userId: m.user_id, displayName: m.display_name, avatarUrl: m.avatar_url, role: roleOf(room, m.user_id),
      adminMuted: Boolean(m.admin_muted), micState: m.mic_state, joinedAt: m.joined_at
    })).sort((a, b) => ({ owner: 0, supervisor: 1, member: 2 }[a.role] - { owner: 0, supervisor: 1, member: 2 }[b.role]));
    const seats = all(`SELECT s.*,u.display_name,u.avatar_url FROM seats s LEFT JOIN users u ON u.id=s.user_id
      WHERE s.room_id=? ORDER BY s.seat_no`, room.id).map((s) => ({
      seatNo: s.seat_no, locked: Boolean(s.locked), userId: s.user_id,
      displayName: s.display_name || null, avatarUrl: s.avatar_url || null
    }));
    const requests = roleOf(room, userId) === "member" ? [] : all(`SELECT r.*,u.display_name,u.avatar_url FROM mic_requests r
      JOIN users u ON u.id=r.user_id WHERE r.room_id=? AND r.status='pending' ORDER BY r.created_at`, room.id)
      .map((r) => ({ id: r.id, userId: r.user_id, displayName: r.display_name, avatarUrl: r.avatar_url, createdAt: r.created_at }));
    const myMember = members.find((m) => m.userId === userId) || null;
    const mySeat = seats.find((seat) => seat.userId === userId)?.seatNo || null;
    const myRequestRow = one("SELECT id,created_at FROM mic_requests WHERE room_id=? AND user_id=? AND status='pending'", room.id, userId);
    const manager = roleOf(room, userId) !== "member";
    const supervisors = all(`SELECT r.user_id,u.display_name,u.avatar_url FROM room_roles r JOIN users u ON u.id=r.user_id
      WHERE r.room_id=? ORDER BY u.display_name`, room.id).map((r) => ({ userId: r.user_id, displayName: r.display_name, avatarUrl: r.avatar_url }));
    const bans = manager ? all(`SELECT b.user_id,u.display_name,b.reason,b.created_at FROM room_bans b JOIN users u ON u.id=b.user_id
      WHERE b.room_id=? ORDER BY b.created_at DESC`, room.id).map((b) => ({ userId: b.user_id, displayName: b.display_name, reason: b.reason, createdAt: b.created_at })) : [];
    const seatBans = manager ? all(`SELECT b.user_id,u.display_name,b.reason,b.created_at FROM seat_bans b JOIN users u ON u.id=b.user_id
      WHERE b.room_id=? ORDER BY b.created_at DESC`, room.id).map((b) => ({ userId: b.user_id, displayName: b.display_name, reason: b.reason, createdAt: b.created_at })) : [];
    return { room: roomView(room, userId), members, seats, micRequests: requests, supervisors, bans, seatBans,
      me: { userId, role: roleOf(room, userId), seatNo: mySeat, micState: myMember?.micState || "off",
        adminMuted: Boolean(myMember?.adminMuted), seatBanned: Boolean(one("SELECT 1 x FROM seat_bans WHERE room_id=? AND user_id=?", room.id, userId)),
        micRequest: myRequestRow ? { id: myRequestRow.id, createdAt: myRequestRow.created_at } : null,
        followingOwner: room.owner_id !== userId && Boolean(one("SELECT 1 x FROM follows WHERE follower_id=? AND followed_id=?", userId, room.owner_id)) } };
  }
  function emitRoomState(roomId) {
    const room = getRoom(roomId);
    for (const member of presentMembers(roomId)) sendToUser(member.user_id, "room_state", roomState(room, member.user_id));
  }
  function checkRate(key, limit, windowMs) {
    const t = Date.now(); const hits = (rate.get(key) || []).filter((x) => t - x < windowMs);
    if (hits.length >= limit) fail(429, "rate_limited", "طلبات كثيرة، انتظر قليلاً");
    hits.push(t); rate.set(key, hits);
  }
  function authUser(req) {
    const bearer = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    const cookie = String(req.headers.cookie || "").match(/(?:^|;\s*)dream_session=([^;]+)/)?.[1];
    const token = bearer || (cookie && decodeURIComponent(cookie));
    if (!token) return null;
    const session = one("SELECT * FROM sessions WHERE token_hash=? AND expires_at>?", sha256(token), now());
    return session ? one("SELECT * FROM users WHERE id=?", session.user_id) : null;
  }
  function requireUser(req) { const user = authUser(req); if (!user) fail(401, "unauthorized", "سجل الدخول أولاً"); return user; }
  function createSession(res, userId) {
    const token = crypto.randomBytes(32).toString("base64url");
    run("INSERT INTO sessions VALUES(?,?,?,?,?)", id("sess"), userId, sha256(token), new Date(Date.now() + 30 * 864e5).toISOString(), now());
    res.setHeader("Set-Cookie", `dream_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30 * 86400}`);
    return token;
  }
  function creditWallet(userId, amount, kind, referenceId, key) {
    run("INSERT OR IGNORE INTO wallets VALUES(?,?,?)", userId, 0, now());
    run("UPDATE wallets SET balance=balance+?,updated_at=? WHERE user_id=?", amount, now(), userId);
    const balance = one("SELECT balance FROM wallets WHERE user_id=?", userId).balance;
    run("INSERT INTO ledger_entries VALUES(?,?,?,?,?,?,?,?)", id("ledger"), userId, amount, balance, kind, referenceId, key || null, now());
    return balance;
  }

  function iceServers() {
    const servers = [];
    const stun = clean(process.env.DREAM_STUN_URLS || "stun:stun.l.google.com:19302", 1000).split(",").map((x) => x.trim()).filter(Boolean);
    if (stun.length) servers.push({ urls: stun });
    const turn = clean(process.env.DREAM_TURN_URLS || "", 1000).split(",").map((x) => x.trim()).filter(Boolean);
    if (turn.length && process.env.DREAM_TURN_USERNAME && process.env.DREAM_TURN_CREDENTIAL)
      servers.push({ urls: turn, username: process.env.DREAM_TURN_USERNAME, credential: process.env.DREAM_TURN_CREDENTIAL });
    return servers;
  }
  async function handleApi(req, res, url, body) {
    const parts = url.pathname.split("/").filter(Boolean); // api,...
    const method = req.method;
    const send = (status, data) => { res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" }); res.end(JSON.stringify(data)); };
    if (url.pathname === "/api/health") return send(200, { ok: true, service: "dream-server", database: "sqlite", realtime: "sse", voice: livekitConfigured() ? "livekit-token-ready" : "webrtc-mesh", turnConfigured: Boolean(process.env.DREAM_TURN_URLS && process.env.DREAM_TURN_USERNAME && process.env.DREAM_TURN_CREDENTIAL) });
    if (url.pathname === "/api/auth/register" && method === "POST") {
      const email = clean(body.email, 160).toLowerCase(), password = String(body.password || ""), name = clean(body.displayName, 60);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || password.length < 8 || !name) fail(400, "invalid_input", "البريد وكلمة سر 8 أحرف على الأقل والاسم مطلوبة");
      checkRate(`register:${req.socket.remoteAddress}`, 10, 3600e3);
      const userId = id("user");
      try {
        transaction(db, () => {
          run("INSERT INTO users VALUES(?,?,?,?,?,?,?,?)", userId, email, hashPassword(password), name, clean(body.avatarUrl, 500), clean(body.bio, 300), now(), now());
          creditWallet(userId, 10000, "welcome_grant", userId, `welcome:${userId}`);
        });
      } catch (e) { if (String(e.message).includes("UNIQUE")) fail(409, "email_exists", "البريد مسجل بالفعل"); throw e; }
      const token = createSession(res, userId);
      return send(201, { token, user: publicUser(one("SELECT * FROM users WHERE id=?", userId)), balance: 10000 });
    }
    if (url.pathname === "/api/auth/login" && method === "POST") {
      const email = clean(body.email, 160).toLowerCase();
      checkRate(`login:${email}:${req.socket.remoteAddress}`, 10, 900e3);
      const user = one("SELECT * FROM users WHERE email=?", email);
      if (!user || !verifyPassword(String(body.password || ""), user.password_hash)) fail(401, "bad_credentials", "بيانات الدخول غير صحيحة");
      const token = createSession(res, user.id);
      return send(200, { token, user: publicUser(user), balance: one("SELECT balance FROM wallets WHERE user_id=?", user.id)?.balance || 0 });
    }
    if (url.pathname === "/api/auth/logout" && method === "POST") {
      const user = requireUser(req);
      const bearer = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
      const cookie = String(req.headers.cookie || "").match(/(?:^|;\s*)dream_session=([^;]+)/)?.[1];
      const token = bearer || (cookie && decodeURIComponent(cookie));
      if (token) run("DELETE FROM sessions WHERE token_hash=?", sha256(token));
      res.setHeader("Set-Cookie", "dream_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0");
      return send(200, { ok: true, userId: user.id });
    }
    const user = requireUser(req);
    if (url.pathname === "/api/me" && method === "GET") return send(200, { user: publicUser(user), balance: one("SELECT balance FROM wallets WHERE user_id=?", user.id)?.balance || 0 });
    if (url.pathname === "/api/me" && method === "PATCH") {
      const name = clean(body.displayName ?? user.display_name, 60), avatar = clean(body.avatarUrl ?? user.avatar_url, 500), bio = clean(body.bio ?? user.bio, 300);
      if (!name || !validUrl(avatar)) fail(400, "invalid_input", "بيانات البروفيل غير صالحة");
      run("UPDATE users SET display_name=?,avatar_url=?,bio=?,updated_at=? WHERE id=?", name, avatar, bio, now(), user.id);
      return send(200, { user: publicUser(one("SELECT * FROM users WHERE id=?", user.id)) });
    }
    if (parts[1] === "users" && parts[2] && !parts[3] && method === "GET") {
      const target = one("SELECT * FROM users WHERE id=?", parts[2]); if (!target) fail(404, "user_not_found", "المستخدم غير موجود");
      return send(200, { user: { ...publicUser(target), followers: one("SELECT COUNT(*) c FROM follows WHERE followed_id=?", target.id).c, followingCount: one("SELECT COUNT(*) c FROM follows WHERE follower_id=?", target.id).c }, following: Boolean(one("SELECT 1 x FROM follows WHERE follower_id=? AND followed_id=?", user.id, target.id)) });
    }
    if (parts[1] === "users" && parts[3] === "follow" && (method === "POST" || method === "DELETE")) {
      const target = one("SELECT * FROM users WHERE id=?", parts[2]); if (!target) fail(404, "user_not_found", "المستخدم غير موجود");
      if (target.id === user.id) fail(400, "self_follow", "لا يمكنك متابعة نفسك");
      if (method === "POST") { run("INSERT OR IGNORE INTO follows VALUES(?,?,?)", user.id, target.id, now()); notify(target.id, "follow", "متابع جديد", `${user.display_name} بدأ بمتابعتك`); }
      else run("DELETE FROM follows WHERE follower_id=? AND followed_id=?", user.id, target.id);
      return send(200, { following: method === "POST" });
    }
    if (url.pathname === "/api/voice-config" && method === "GET") {
      return send(200, { mode: livekitConfigured() ? "livekit" : "webrtc-mesh", livekitConfigured: livekitConfigured(),
        iceServers: iceServers(), turnConfigured: iceServers().some((server) => JSON.stringify(server.urls).includes("turn:")) });
    }
    if (parts[1] === "users" && parts[3] === "messages" && (method === "GET" || method === "POST")) {
      const target = one("SELECT * FROM users WHERE id=?", parts[2]);
      if (!target) fail(404, "user_not_found", "المستخدم غير موجود");
      if (target.id === user.id) fail(400, "self_message", "لا يمكنك مراسلة نفسك");
      if (method === "GET") {
        run("UPDATE private_messages SET read_at=? WHERE sender_id=? AND recipient_id=? AND read_at IS NULL", now(), target.id, user.id);
        const rows = all(`SELECT * FROM private_messages
          WHERE (sender_id=? AND recipient_id=?) OR (sender_id=? AND recipient_id=?)
          ORDER BY created_at DESC LIMIT 100`, user.id, target.id, target.id, user.id).reverse();
        return send(200, { user: publicUser(target), messages: rows.map((m) => ({
          id: m.id, senderId: m.sender_id, recipientId: m.recipient_id, body: m.body, createdAt: m.created_at, readAt: m.read_at })) });
      }
      const text = clean(body.body, 1000);
      if (!text) fail(400, "empty_message", "الرسالة فارغة");
      checkRate(`private:${user.id}:${target.id}`, 30, 60000);
      const recent = one("SELECT body,created_at FROM private_messages WHERE sender_id=? AND recipient_id=? ORDER BY created_at DESC LIMIT 1", user.id, target.id);
      if (recent && recent.body === text && Date.now() - Date.parse(recent.created_at) < 5000) fail(429, "duplicate_message", "لا تكرر الرسالة نفسها بسرعة");
      const message = { id: id("dm"), senderId: user.id, recipientId: target.id, body: text, createdAt: now(), readAt: null };
      run("INSERT INTO private_messages VALUES(?,?,?,?,?,?)", message.id, user.id, target.id, text, message.createdAt, null);
      sendToUser(target.id, "private_message", { message, sender: { id: user.id, displayName: user.display_name, avatarUrl: user.avatar_url } });
      notify(target.id, "private_message", "رسالة خاصة جديدة", user.display_name, { userId: user.id });
      return send(201, { message });
    }
    if (url.pathname === "/api/wallet" && method === "GET") {
      return send(200, { balance: one("SELECT balance FROM wallets WHERE user_id=?", user.id)?.balance || 0,
        ledger: all("SELECT * FROM ledger_entries WHERE user_id=? ORDER BY created_at DESC LIMIT 100", user.id) });
    }
    if (url.pathname === "/api/wallet/dev-grant" && method === "POST") {
      if (!allowDevGrants) fail(404, "not_found", "غير متاح");
      const amount = Math.floor(Number(body.amount));
      if (!(amount > 0 && amount <= 1000000)) fail(400, "invalid_amount", "مبلغ غير صالح");
      const balance = transaction(db, () => creditWallet(user.id, amount, "dev_grant", null, clean(body.idempotencyKey, 100) || id("dev")));
      return send(200, { balance });
    }
    if (url.pathname === "/api/gifts" && method === "GET") return send(200, { gifts: all("SELECT * FROM gifts WHERE active=1 ORDER BY price") });
    if (url.pathname === "/api/notifications" && method === "GET") {
      return send(200, { notifications: all("SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100", user.id)
        .map((n) => ({ ...n, data: JSON.parse(n.data_json || "{}") })) });
    }
    if (url.pathname === "/api/notifications/read" && method === "POST") {
      run("UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL", now(), user.id); return send(200, { ok: true });
    }
    if (url.pathname === "/api/events" && method === "GET") {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
      res.write(`event: ready\ndata: ${JSON.stringify({ userId: user.id })}\n\n`);
      if (!clients.has(user.id)) clients.set(user.id, new Set());
      clients.get(user.id).add(res);
      const ping = setInterval(() => res.write(": ping\n\n"), 25000);
      req.on("close", () => { clearInterval(ping); clients.get(user.id)?.delete(res); });
      return;
    }
    if (url.pathname === "/api/rooms" && method === "GET") {
      expirePresence();
      const rooms = all("SELECT * FROM rooms ORDER BY created_at DESC LIMIT 200").map((r) => roomView(r, user.id));
      return send(200, { rooms });
    }
    if (url.pathname === "/api/rooms" && method === "POST") {
      const name = clean(body.name, 80), privacy = body.privacy === "private" ? "private" : "public";
      const seatCount = Math.min(20, Math.max(1, Math.floor(Number(body.seatCount) || 10)));
      const imageUrl = clean(body.imageUrl, 500), backgroundUrl = clean(body.backgroundUrl, 500);
      if (!name || !validUrl(imageUrl) || !validUrl(backgroundUrl)) fail(400, "invalid_input", "اسم الغرفة أو الصور غير صالحة");
      if (privacy === "private" && String(body.password || "").length < 4) fail(400, "weak_room_password", "كلمة سر الغرفة 4 أحرف على الأقل");
      const roomId = id("room");
      try {
        transaction(db, () => {
          run("INSERT INTO rooms VALUES(?,?,?,?,?,?,?,?,?,?,?,?)", roomId, user.id, name, clean(body.description, 500), imageUrl, backgroundUrl,
            privacy, privacy === "private" ? hashPassword(String(body.password)) : null, "active", seatCount, now(), now());
          for (let seat = 1; seat <= seatCount; seat++) run("INSERT INTO seats(room_id,seat_no) VALUES(?,?)", roomId, seat);
          audit(roomId, user.id, "room.create", roomId, { privacy, seatCount });
        });
      } catch (e) { if (String(e.message).includes("UNIQUE")) fail(409, "one_room_only", "عندك غرفة واحدة بالفعل"); throw e; }
      return send(201, { room: roomView(getRoom(roomId), user.id) });
    }
    if (parts[1] !== "rooms" || !parts[2]) fail(404, "not_found", "المسار غير موجود");
    const room = getRoom(parts[2]);
    const action = parts[3] || "";
    if (!action && method === "GET") { requirePresent(room.id, user.id); return send(200, roomState(room, user.id)); }
    if (!action && method === "DELETE") {
      if (room.owner_id !== user.id) fail(403, "owner_only", "حذف الغرفة للمالك فقط");
      const members = presentMembers(room.id).map((m) => m.user_id);
      transaction(db, () => {
        audit(room.id, user.id, "room.delete", room.id, { name: room.name });
        run("DELETE FROM rooms WHERE id=?", room.id);
      });
      for (const memberId of members) sendToUser(memberId, "room_deleted", { roomId: room.id });
      return send(200, { ok: true });
    }
    if (!action && method === "PATCH") {
      if (room.owner_id !== user.id) fail(403, "owner_only", "تعديل الغرفة للمالك فقط");
      const name = clean(body.name ?? room.name, 80), privacy = body.privacy === "private" ? "private" : body.privacy === "public" ? "public" : room.privacy;
      const imageUrl = clean(body.imageUrl ?? room.image_url, 500), backgroundUrl = clean(body.backgroundUrl ?? room.background_url, 500);
      if (!name || !validUrl(imageUrl) || !validUrl(backgroundUrl)) fail(400, "invalid_input", "بيانات الغرفة غير صالحة");
      let passwordHash = privacy === "public" ? null : room.password_hash;
      if (body.password !== undefined && body.password !== "") {
        if (String(body.password).length < 4) fail(400, "weak_room_password", "كلمة سر الغرفة قصيرة");
        passwordHash = hashPassword(String(body.password));
      }
      if (privacy === "private" && !passwordHash) fail(400, "password_required", "الغرفة الخاصة تحتاج كلمة سر");
      const requestedSeats = body.seatCount === undefined ? room.seat_count : Math.min(20, Math.max(1, Math.floor(Number(body.seatCount) || room.seat_count)));
      transaction(db, () => {
        if (requestedSeats > room.seat_count) {
          for (let seat = room.seat_count + 1; seat <= requestedSeats; seat++) run("INSERT OR IGNORE INTO seats(room_id,seat_no) VALUES(?,?)", room.id, seat);
        } else if (requestedSeats < room.seat_count) {
          const occupied = one("SELECT COUNT(*) c FROM seats WHERE room_id=? AND seat_no>? AND user_id IS NOT NULL", room.id, requestedSeats).c;
          if (occupied) fail(409, "seats_occupied", "لا يمكن تقليل المقاعد وبعضها مشغول");
          run("DELETE FROM seats WHERE room_id=? AND seat_no>?", room.id, requestedSeats);
        }
        run("UPDATE rooms SET name=?,description=?,image_url=?,background_url=?,privacy=?,password_hash=?,seat_count=?,updated_at=? WHERE id=?",
          name, clean(body.description ?? room.description, 500), imageUrl, backgroundUrl, privacy, passwordHash, requestedSeats, now(), room.id);
      });
      audit(room.id, user.id, "room.update", room.id, { privacy }); emitRoomState(room.id);
      return send(200, { room: roomView(getRoom(room.id), user.id) });
    }
    if (action === "join" && method === "POST") {
      if (one("SELECT 1 x FROM room_bans WHERE room_id=? AND user_id=?", room.id, user.id)) fail(403, "banned", "أنت محظور من هذه الغرفة");
      const role = roleOf(room, user.id);
      if (room.status === "closed" && role === "member") fail(403, "room_closed", "الغرفة مغلقة مؤقتاً");
      if (room.privacy === "private" && role === "member" && !verifyPassword(String(body.password || ""), room.password_hash))
        fail(403, "bad_room_password", "كلمة سر الغرفة غير صحيحة");
      run(`INSERT INTO room_members(room_id,user_id,present,joined_at,last_seen_at) VALUES(?,?,1,?,?)
        ON CONFLICT(room_id,user_id) DO UPDATE SET present=1,joined_at=excluded.joined_at,last_seen_at=excluded.last_seen_at`, room.id, user.id, now(), now());
      audit(room.id, user.id, "room.join", user.id); systemMessage(room.id, `دخل ${user.display_name} إلى الغرفة`); emitRoomState(room.id);
      return send(200, roomState(getRoom(room.id), user.id));
    }
    if (action === "leave" && method === "POST") {
      requirePresent(room.id, user.id);
      transaction(db, () => {
        run("UPDATE seats SET user_id=NULL WHERE room_id=? AND user_id=?", room.id, user.id);
        run("UPDATE mic_requests SET status='cancelled',decided_at=? WHERE room_id=? AND user_id=? AND status='pending'", now(), room.id, user.id);
        run("UPDATE room_members SET present=0,mic_state='off',last_seen_at=? WHERE room_id=? AND user_id=?", now(), room.id, user.id);
      });
      systemMessage(room.id, `غادر ${user.display_name} الغرفة`); emitRoomState(room.id);
      return send(200, { ok: true });
    }
    if (action === "heartbeat" && method === "POST") {
      requirePresent(room.id, user.id);
      run("UPDATE room_members SET last_seen_at=? WHERE room_id=? AND user_id=?", now(), room.id, user.id);
      return send(200, roomState(getRoom(room.id), user.id));
    }
    if (action === "move-user" && method === "POST") {
      requirePresent(room.id, user.id);
      const targetId = clean(body.userId, 100), seatNo = Math.floor(Number(body.seatNo));
      if (!one("SELECT 1 x FROM room_members WHERE room_id=? AND user_id=? AND present=1", room.id, targetId)) fail(404, "target_not_present", "المستخدم غير حاضر");
      assertCanModerate(room, user.id, targetId);
      const seat = one("SELECT * FROM seats WHERE room_id=? AND seat_no=?", room.id, seatNo);
      if (!seat) fail(404, "seat_not_found", "المقعد غير موجود");
      if (seat.locked) fail(409, "seat_locked", "المقعد مقفل");
      if (seat.user_id && seat.user_id !== targetId) fail(409, "seat_taken", "المقعد مشغول");
      if (one("SELECT 1 x FROM seat_bans WHERE room_id=? AND user_id=?", room.id, targetId)) fail(403, "seat_banned", "المستخدم ممنوع من المقاعد");
      transaction(db, () => {
        run("UPDATE seats SET user_id=NULL WHERE room_id=? AND user_id=?", room.id, targetId);
        const changed = run("UPDATE seats SET user_id=? WHERE room_id=? AND seat_no=? AND locked=0 AND (user_id IS NULL OR user_id=?)", targetId, room.id, seatNo, targetId);
        if (!changed.changes) fail(409, "seat_taken", "المقعد لم يعد متاحاً");
        audit(room.id, user.id, "seat.move_user", targetId, { seatNo });
      });
      notify(targetId, "seat_moved", "تم نقلك إلى مقعد آخر", room.name, { roomId: room.id, seatNo });
      emitRoomState(room.id); return send(200, roomState(getRoom(room.id), user.id));
    }
    if (action === "close" || action === "reopen") {
      if (method !== "POST") fail(405, "method", "طريقة غير مدعومة");
      if (room.owner_id !== user.id) fail(403, "owner_only", "إغلاق/فتح الغرفة للمالك فقط");
      run("UPDATE rooms SET status=?,updated_at=? WHERE id=?", action === "close" ? "closed" : "active", now(), room.id);
      audit(room.id, user.id, `room.${action}`, room.id); emitRoomState(room.id);
      return send(200, { room: roomView(getRoom(room.id), user.id) });
    }
    if (action === "transfer-owner" && method === "POST") {
      if (room.owner_id !== user.id) fail(403, "owner_only", "نقل الملكية للمالك فقط");
      const target = one("SELECT * FROM users WHERE id=?", clean(body.userId, 100));
      if (!target || target.id === user.id) fail(400, "invalid_target", "المستخدم الجديد غير صالح");
      if (one("SELECT 1 x FROM rooms WHERE owner_id=?", target.id)) fail(409, "target_has_room", "المستخدم يملك غرفة بالفعل");
      transaction(db, () => {
        run("UPDATE rooms SET owner_id=?,updated_at=? WHERE id=?", target.id, now(), room.id);
        run("DELETE FROM room_roles WHERE room_id=? AND user_id IN (?,?)", room.id, user.id, target.id);
        audit(room.id, user.id, "room.transfer_owner", target.id);
      });
      notify(target.id, "room_owner", "أصبحت مالك غرفة", room.name, { roomId: room.id }); emitRoomState(room.id);
      return send(200, { room: roomView(getRoom(room.id), user.id) });
    }
    if (action === "supervisors" && method === "POST") {
      if (room.owner_id !== user.id) fail(403, "owner_only", "تعيين المشرفين للمالك فقط");
      const targetId = clean(body.userId, 100);
      if (!one("SELECT 1 x FROM users WHERE id=?", targetId) || targetId === room.owner_id) fail(400, "invalid_target", "المشرف غير صالح");
      if (body.enabled === false) run("DELETE FROM room_roles WHERE room_id=? AND user_id=?", room.id, targetId);
      else run("INSERT OR IGNORE INTO room_roles VALUES(?,?,?,?)", room.id, targetId, "supervisor", now());
      audit(room.id, user.id, body.enabled === false ? "supervisor.remove" : "supervisor.add", targetId);
      notify(targetId, "role", "تغيرت صلاحياتك", body.enabled === false ? "أُلغي إشرافك" : "أصبحت مشرفاً", { roomId: room.id });
      emitRoomState(room.id); return send(200, roomState(getRoom(room.id), user.id));
    }
    // All remaining room actions require presence, except unban by a manager.
    if (!(action === "unban" && roleOf(room, user.id) !== "member")) requirePresent(room.id, user.id);
    if (action === "seats" && parts[4] && method === "POST") {
      const seatNo = Math.floor(Number(parts[4])); const verb = parts[5] || "sit";
      const seat = one("SELECT * FROM seats WHERE room_id=? AND seat_no=?", room.id, seatNo);
      if (!seat) fail(404, "seat_not_found", "المقعد غير موجود");
      if (verb === "sit" || verb === "move") {
        if (one("SELECT 1 x FROM seat_bans WHERE room_id=? AND user_id=?", room.id, user.id)) fail(403, "seat_banned", "أنت ممنوع من الجلوس في المقاعد");
        if (seat.locked) fail(409, "seat_locked", "المقعد مقفل");
        if (seat.user_id && seat.user_id !== user.id) fail(409, "seat_taken", "المقعد مشغول");
        transaction(db, () => {
          run("UPDATE seats SET user_id=NULL WHERE room_id=? AND user_id=?", room.id, user.id);
          const changed = run("UPDATE seats SET user_id=? WHERE room_id=? AND seat_no=? AND locked=0 AND (user_id IS NULL OR user_id=?)", user.id, room.id, seatNo, user.id);
          if (!changed.changes) fail(409, "seat_taken", "المقعد لم يعد متاحاً");
        });
        audit(room.id, user.id, "seat.sit", user.id, { seatNo });
      } else if (verb === "leave") {
        run("UPDATE seats SET user_id=NULL WHERE room_id=? AND seat_no=? AND user_id=?", room.id, seatNo, user.id);
        run("UPDATE room_members SET mic_state='off' WHERE room_id=? AND user_id=?", room.id, user.id);
      } else if (verb === "lock" || verb === "unlock") {
        requireManager(room, user.id);
        if (verb === "lock" && seat.user_id) fail(409, "seat_occupied", "أنزل المستخدم قبل قفل المقعد");
        run("UPDATE seats SET locked=? WHERE room_id=? AND seat_no=?", verb === "lock" ? 1 : 0, room.id, seatNo);
        audit(room.id, user.id, `seat.${verb}`, null, { seatNo });
      } else fail(404, "not_found", "إجراء مقعد غير معروف");
      emitRoomState(room.id); return send(200, roomState(getRoom(room.id), user.id));
    }
    if (action === "mic-state" && method === "POST") {
      const member = requirePresent(room.id, user.id);
      const seated = one("SELECT 1 x FROM seats WHERE room_id=? AND user_id=?", room.id, user.id);
      const state = ["off", "on", "muted"].includes(body.state) ? body.state : "off";
      if (state === "on" && !seated) fail(403, "not_seated", "يجب الجلوس في مقعد لتشغيل الميكروفون");
      if (state === "on" && member.admin_muted) fail(403, "admin_muted", "الميكروفون مكتوم إدارياً");
      run("UPDATE room_members SET mic_state=?,last_seen_at=? WHERE room_id=? AND user_id=?", state, now(), room.id, user.id);
      emitRoomState(room.id); return send(200, { micState: state });
    }
    if (action === "mic-requests" && method === "POST" && !parts[4]) {
      checkRate(`mic:${room.id}:${user.id}`, 3, 60000);
      if (one("SELECT 1 x FROM seats WHERE room_id=? AND user_id=?", room.id, user.id)) fail(409, "already_seated", "أنت جالس بالفعل");
      if (one("SELECT 1 x FROM seat_bans WHERE room_id=? AND user_id=?", room.id, user.id)) fail(403, "seat_banned", "أنت ممنوع من المقاعد");
      const requestId = id("mic");
      try { run("INSERT INTO mic_requests(id,room_id,user_id,status,created_at) VALUES(?,?,?,'pending',?)", requestId, room.id, user.id, now()); }
      catch (_) { fail(409, "request_pending", "طلبك ما يزال قيد الانتظار"); }
      for (const m of presentMembers(room.id)) if (roleOf(room, m.user_id) !== "member")
        notify(m.user_id, "mic_request", "طلب صعود إلى المايك", user.display_name, { roomId: room.id, requestId });
      emitRoomState(room.id); return send(201, { requestId, status: "pending" });
    }
    if (action === "mic-requests" && parts[4] && method === "POST") {
      const request = one("SELECT * FROM mic_requests WHERE id=? AND room_id=?", parts[4], room.id);
      if (!request || request.status !== "pending") fail(404, "request_not_pending", "الطلب غير موجود أو تم البت فيه");
      const verb = parts[5];
      if (verb === "cancel") {
        if (request.user_id !== user.id) fail(403, "forbidden", "إلغاء الطلب لصاحبه فقط");
        run("UPDATE mic_requests SET status='cancelled',decided_at=? WHERE id=?", now(), request.id);
      } else if (verb === "accept" || verb === "reject") {
        requireManager(room, user.id);
        if (verb === "reject") {
          run("UPDATE mic_requests SET status='rejected',decided_at=?,decided_by=? WHERE id=?", now(), user.id, request.id);
          notify(request.user_id, "mic_rejected", "رُفض طلب المايك", room.name, { roomId: room.id });
        } else {
          transaction(db, () => {
            const free = one("SELECT seat_no FROM seats WHERE room_id=? AND locked=0 AND user_id IS NULL ORDER BY seat_no LIMIT 1", room.id);
            if (!free) fail(409, "no_free_seat", "لا يوجد مقعد فارغ");
            run("UPDATE seats SET user_id=NULL WHERE room_id=? AND user_id=?", room.id, request.user_id);
            run("UPDATE seats SET user_id=? WHERE room_id=? AND seat_no=?", request.user_id, room.id, free.seat_no);
            run("UPDATE mic_requests SET status='accepted',decided_at=?,decided_by=? WHERE id=?", now(), user.id, request.id);
          });
          notify(request.user_id, "mic_accepted", "قُبل طلب المايك", room.name, { roomId: room.id });
          systemMessage(room.id, `صعد ${one("SELECT display_name FROM users WHERE id=?", request.user_id).display_name} إلى المايك`);
        }
        audit(room.id, user.id, `mic_request.${verb}`, request.user_id);
      } else fail(404, "not_found", "إجراء طلب غير معروف");
      emitRoomState(room.id); return send(200, roomState(getRoom(room.id), user.id));
    }
    if (["remove-seat", "seat-ban", "seat-unban", "admin-mute", "kick", "ban", "unban"].includes(action) && method === "POST") {
      const targetId = clean(body.userId, 100);
      const target = one("SELECT * FROM users WHERE id=?", targetId);
      if (!target) fail(404, "user_not_found", "المستخدم غير موجود");
      assertCanModerate(room, user.id, targetId);
      transaction(db, () => {
        if (action === "remove-seat" || action === "seat-ban" || action === "kick" || action === "ban") {
          run("UPDATE seats SET user_id=NULL WHERE room_id=? AND user_id=?", room.id, targetId);
          run("UPDATE room_members SET mic_state='off' WHERE room_id=? AND user_id=?", room.id, targetId);
        }
        if (action === "seat-ban") run("INSERT OR REPLACE INTO seat_bans VALUES(?,?,?,?,?)", room.id, targetId, user.id, clean(body.reason, 300), now());
        if (action === "seat-unban") run("DELETE FROM seat_bans WHERE room_id=? AND user_id=?", room.id, targetId);
        if (action === "admin-mute") run("UPDATE room_members SET admin_muted=?,mic_state=CASE WHEN ?=1 THEN 'muted' ELSE mic_state END WHERE room_id=? AND user_id=?",
          body.muted === false ? 0 : 1, body.muted === false ? 0 : 1, room.id, targetId);
        if (action === "kick" || action === "ban") {
          run("UPDATE room_members SET present=0 WHERE room_id=? AND user_id=?", room.id, targetId);
          run("UPDATE mic_requests SET status='cancelled',decided_at=? WHERE room_id=? AND user_id=? AND status='pending'", now(), room.id, targetId);
        }
        if (action === "ban") run("INSERT OR REPLACE INTO room_bans VALUES(?,?,?,?,?)", room.id, targetId, user.id, clean(body.reason, 300), now());
        if (action === "unban") run("DELETE FROM room_bans WHERE room_id=? AND user_id=?", room.id, targetId);
        audit(room.id, user.id, `moderation.${action}`, targetId, { reason: clean(body.reason, 300) });
      });
      notify(targetId, action, "إجراء إداري في الغرفة", room.name, { roomId: room.id, action });
      emitRoomState(room.id); return send(200, { ok: true, action, targetId });
    }
    if (action === "messages" && method === "GET") {
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 50));
      const rows = all("SELECT * FROM messages WHERE room_id=? ORDER BY created_at DESC LIMIT ?", room.id, limit).reverse();
      return send(200, { messages: rows.map(messageView) });
    }
    if (action === "messages" && method === "POST" && !parts[4]) {
      const text = clean(body.body, 1000);
      if (!text) fail(400, "empty_message", "الرسالة فارغة");
      checkRate(`chat:${room.id}:${user.id}`, 20, 60000);
      const recent = one("SELECT body,created_at FROM messages WHERE room_id=? AND user_id=? ORDER BY created_at DESC LIMIT 1", room.id, user.id);
      if (recent && recent.body === text && Date.now() - Date.parse(recent.created_at) < 10000) fail(429, "duplicate_message", "لا تكرر الرسالة نفسها بسرعة");
      const msg = { id: id("msg"), room_id: room.id, user_id: user.id, kind: "user", body: text, created_at: now() };
      run("INSERT INTO messages(id,room_id,user_id,kind,body,created_at) VALUES(?,?,?,?,?,?)", msg.id, room.id, user.id, "user", text, msg.created_at);
      broadcastRoom(room.id, "message", { message: messageView(msg) });
      return send(201, { message: messageView(msg) });
    }
    if (action === "messages" && parts[5] === "delete" && method === "POST") {
      const msg = one("SELECT * FROM messages WHERE id=? AND room_id=?", parts[4], room.id);
      if (!msg) fail(404, "message_not_found", "الرسالة غير موجودة");
      if (msg.user_id !== user.id) { requireManager(room, user.id); if (msg.user_id) assertCanModerate(room, user.id, msg.user_id); }
      run("UPDATE messages SET deleted_at=?,deleted_by=? WHERE id=?", now(), user.id, msg.id);
      audit(room.id, user.id, "message.delete", msg.user_id, { messageId: msg.id });
      broadcastRoom(room.id, "message_deleted", { messageId: msg.id });
      return send(200, { ok: true });
    }
    if (action === "gifts" && method === "POST") {
      const gift = one("SELECT * FROM gifts WHERE id=? AND active=1", clean(body.giftId, 100));
      const key = clean(body.idempotencyKey, 128);
      if (!gift || !key) fail(400, "invalid_gift", "الهدية ومفتاح عدم التكرار مطلوبان");
      const existing = one("SELECT * FROM gift_transactions WHERE sender_id=? AND idempotency_key=?", user.id, key);
      if (existing) return send(200, { transaction: existing, balance: one("SELECT balance FROM wallets WHERE user_id=?", user.id).balance, duplicate: true });
      let recipients;
      if (body.all === true) recipients = presentMembers(room.id).filter((m) => m.user_id !== user.id).map((m) => m.user_id);
      else {
        const recipientId = clean(body.recipientId, 100);
        if (!recipientId || recipientId === user.id || !one("SELECT 1 x FROM room_members WHERE room_id=? AND user_id=? AND present=1", room.id, recipientId))
          fail(400, "invalid_recipient", "المستلم يجب أن يكون حاضراً في الغرفة");
        recipients = [recipientId];
      }
      if (!recipients.length) fail(400, "no_recipients", "لا يوجد مستلمون");
      const total = gift.price * recipients.length; const txId = id("gift_tx");
      const result = transaction(db, () => {
        const raced = one("SELECT * FROM gift_transactions WHERE sender_id=? AND idempotency_key=?", user.id, key);
        if (raced) return { tx: raced, duplicate: true };
        run("INSERT OR IGNORE INTO wallets VALUES(?,?,?)", user.id, 0, now());
        const debit = run("UPDATE wallets SET balance=balance-?,updated_at=? WHERE user_id=? AND balance>=?", total, now(), user.id, total);
        if (!debit.changes) fail(402, "insufficient_balance", "الرصيد غير كافٍ");
        const senderBalance = one("SELECT balance FROM wallets WHERE user_id=?", user.id).balance;
        run("INSERT INTO gift_transactions VALUES(?,?,?,?,?,?,?,?)", txId, user.id, room.id, gift.id, recipients.length, total, key, now());
        run("INSERT INTO ledger_entries VALUES(?,?,?,?,?,?,?,?)", id("ledger"), user.id, -total, senderBalance, "gift_send", txId, key, now());
        for (const recipientId of recipients) creditWallet(recipientId, gift.price, "gift_receive", txId, key);
        audit(room.id, user.id, "gift.send", recipients.join(","), { giftId: gift.id, total, txId });
        return { tx: one("SELECT * FROM gift_transactions WHERE id=?", txId), duplicate: false, balance: senderBalance };
      });
      if (!result.duplicate) {
        for (const recipientId of recipients) notify(recipientId, "gift", "وصلتك هدية", `${user.display_name}: ${gift.name}`, { roomId: room.id, giftId: gift.id });
        systemMessage(room.id, `أرسل ${user.display_name} هدية ${gift.name}`);
        broadcastRoom(room.id, "gift", { gift, senderId: user.id, recipients, transactionId: result.tx.id });
      }
      return send(result.duplicate ? 200 : 201, { transaction: result.tx, gift, recipients, balance: result.balance ?? one("SELECT balance FROM wallets WHERE user_id=?", user.id).balance, duplicate: result.duplicate });
    }
    if (action === "signal" && method === "POST") {
      const toUserId = clean(body.toUserId, 100), type = clean(body.type, 40);
      if (!["offer", "answer", "ice", "hangup"].includes(type)) fail(400, "invalid_signal", "نوع إشارة WebRTC غير صالح");
      if (!one("SELECT 1 x FROM room_members WHERE room_id=? AND user_id=? AND present=1", room.id, toUserId)) fail(404, "peer_not_present", "الطرف الآخر غير حاضر");
      checkRate(`signal:${room.id}:${user.id}`, 300, 60000);
      sendToUser(toUserId, "webrtc_signal", { roomId: room.id, fromUserId: user.id, type, payload: body.payload ?? null });
      return send(202, { delivered: true, note: "Signaling only; media requires WebRTC peers and TURN/SFU for production." });
    }
    if (action === "voice-token" && method === "POST") {
      if (!livekitConfigured()) fail(501, "sfu_not_configured", "خدمة الصوت SFU غير مهيأة: يلزم LiveKit أو بديل ومفاتيح حقيقية واستضافة");
      const seated = one("SELECT 1 x FROM seats WHERE room_id=? AND user_id=?", room.id, user.id);
      const member = requirePresent(room.id, user.id);
      return send(200, { provider: "livekit", url: process.env.LIVEKIT_URL, canPublish: Boolean(seated) && !member.admin_muted, token: livekitToken(room, user, Boolean(seated) && !member.admin_muted) });
    }
    if (action === "audit" && method === "GET") {
      requireManager(room, user.id);
      const auditRows = all(`SELECT a.*,actor.display_name actor_name,target.display_name target_name FROM audit_logs a
        LEFT JOIN users actor ON actor.id=a.actor_id LEFT JOIN users target ON target.id=a.target_id
        WHERE a.room_id=? ORDER BY a.created_at DESC LIMIT 200`, room.id).map((a) => ({
          id: a.id, action: a.action, actorId: a.actor_id, actorName: a.actor_name, targetId: a.target_id,
          targetName: a.target_name, details: JSON.parse(a.details_json || "{}"), createdAt: a.created_at }));
      return send(200, { audit: auditRows });
    }
    if (action === "reports" && method === "POST" && !parts[4]) {
      const reason = clean(body.reason, 500), targetUserId = clean(body.targetUserId, 100) || null;
      if (!reason) fail(400, "reason_required", "سبب الإبلاغ مطلوب");
      if (targetUserId && !one("SELECT 1 x FROM users WHERE id=?", targetUserId)) fail(404, "user_not_found", "المستخدم المُبلّغ عنه غير موجود");
      checkRate(`report:${room.id}:${user.id}`, 5, 3600e3);
      const reportId = id("report");
      run("INSERT INTO reports(id,room_id,reporter_id,target_user_id,reason,created_at) VALUES(?,?,?,?,?,?)", reportId, room.id, user.id, targetUserId, reason, now());
      audit(room.id, user.id, "report.create", targetUserId || room.id, { reportId, reason });
      for (const m of presentMembers(room.id)) if (roleOf(room, m.user_id) !== "member")
        notify(m.user_id, "report", "بلاغ جديد في الغرفة", reason, { roomId: room.id, reportId });
      return send(201, { ok: true, reportId });
    }
    if (action === "reports" && method === "GET") {
      requireManager(room, user.id);
      const reports = all(`SELECT r.*,reporter.display_name reporter_name,target.display_name target_name FROM reports r
        JOIN users reporter ON reporter.id=r.reporter_id LEFT JOIN users target ON target.id=r.target_user_id
        WHERE r.room_id=? ORDER BY r.created_at DESC LIMIT 200`, room.id).map((r) => ({
          id: r.id, reporterId: r.reporter_id, reporterName: r.reporter_name, targetUserId: r.target_user_id,
          targetName: r.target_name, reason: r.reason, status: r.status, createdAt: r.created_at, reviewedAt: r.reviewed_at }));
      return send(200, { reports });
    }
    if (action === "reports" && parts[4] && parts[5] === "review" && method === "POST") {
      requireManager(room, user.id);
      const status = body.status === "dismissed" ? "dismissed" : "reviewed";
      const changed = run("UPDATE reports SET status=?,reviewed_at=?,reviewed_by=? WHERE id=? AND room_id=?", status, now(), user.id, parts[4], room.id);
      if (!changed.changes) fail(404, "report_not_found", "البلاغ غير موجود");
      audit(room.id, user.id, "report.review", null, { reportId: parts[4], status });
      return send(200, { ok: true, status });
    }
    fail(404, "not_found", "المسار غير موجود");
  }
  function livekitConfigured() { return Boolean(process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET); }
  function livekitToken(room, user, canPublish) {
    const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
    const header = b64({ alg: "HS256", typ: "JWT" });
    const payload = b64({ iss: process.env.LIVEKIT_API_KEY, sub: user.id, name: user.display_name,
      nbf: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600,
      video: { roomJoin: true, room: room.id, canPublish, canSubscribe: true, canPublishData: true } });
    const signature = crypto.createHmac("sha256", process.env.LIVEKIT_API_SECRET).update(`${header}.${payload}`).digest("base64url");
    return `${header}.${payload}.${signature}`;
  }

  const mime = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
    ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".md": "text/markdown; charset=utf-8" };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    try {
      if (url.pathname.startsWith("/api/")) {
        let raw = "";
        for await (const chunk of req) { raw += chunk; if (raw.length > 1_000_000) fail(413, "too_large", "الطلب كبير جداً"); }
        let body = {};
        if (raw) { try { body = JSON.parse(raw); } catch (_) { fail(400, "bad_json", "JSON غير صالح"); } }
        await handleApi(req, res, url, body);
        return;
      }
      const requested = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
      const file = path.resolve(ROOT, `.${requested}`);
      const relative = path.relative(ROOT, file);
      const publicFiles = new Set(["index.html", "styles.css", "app.js", "assets.js", "server-client.js"]);
      const publicAsset = relative.startsWith(`assets${path.sep}`) && [".webp", ".png", ".jpg", ".jpeg", ".svg"].includes(path.extname(file).toLowerCase());
      if (!file.startsWith(ROOT) || (!publicFiles.has(relative) && !publicAsset) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404); return res.end("Not found");
      }
      res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" });
      fs.createReadStream(file).pipe(res);
    } catch (error) {
      if (res.headersSent) return res.end();
      const status = error instanceof ApiError ? error.status : 500;
      if (status === 500) console.error(error);
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: error.code || "server_error", message: status === 500 ? "خطأ داخلي" : error.message }));
    }
  });
  return { server, db };
}
if (require.main === module) {
  const port = Number(process.env.PORT) || 8000;
  const { server } = createApp();
  server.listen(port, () => console.log(`Dream server: http://localhost:${port}`));
}
module.exports = { createApp };
