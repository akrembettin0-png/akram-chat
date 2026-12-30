"use strict";
const assert = require("node:assert/strict");
const { createApp } = require("./app");

async function main() {
  const { server, db } = createApp({ dbPath: ":memory:", allowDevGrants: true });
  await new Promise((resolve) => server.listen(0, resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, { method = "GET", token, body } = {}) => {
    const res = await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  };
  const register = async (name) => {
    const r = await call("/api/auth/register", { method: "POST", body: { email: `${name}@example.com`, password: "password123", displayName: name } });
    assert.equal(r.status, 201, JSON.stringify(r.data)); return { token: r.data.token, user: r.data.user };
  };
  try {
    const owner = await register("owner"), mod = await register("mod"), guest = await register("guest"), other = await register("other");
    let r = await call("/api/rooms", { method: "POST", token: owner.token, body: { name: "غرفة الاختبار", description: "حقيقية", privacy: "private", password: "secret", seatCount: 3 } });
    assert.equal(r.status, 201); const roomId = r.data.room.id;
    r = await call("/api/rooms", { method: "POST", token: owner.token, body: { name: "ثانية" } });
    assert.equal(r.status, 409, "one room per owner");
    for (const person of [owner, mod, guest, other]) {
      r = await call(`/api/rooms/${roomId}/join`, { method: "POST", token: person.token, body: { password: "secret" } });
      assert.equal(r.status, 200, JSON.stringify(r.data));
    }
    r = await call(`/api/rooms/${roomId}/supervisors`, { method: "POST", token: owner.token, body: { userId: mod.user.id } });
    assert.equal(r.status, 200);
    r = await call(`/api/rooms/${roomId}/seats/1/sit`, { method: "POST", token: owner.token, body: {} }); assert.equal(r.status, 200);
    r = await call(`/api/rooms/${roomId}/mic-requests`, { method: "POST", token: guest.token, body: {} }); assert.equal(r.status, 201);
    const requestId = r.data.requestId;
    r = await call(`/api/rooms/${roomId}/mic-requests`, { method: "POST", token: guest.token, body: {} }); assert.equal(r.status, 409);
    r = await call(`/api/rooms/${roomId}/mic-requests/${requestId}/accept`, { method: "POST", token: mod.token, body: {} }); assert.equal(r.status, 200);
    assert.equal(r.data.seats.find((s) => s.userId === guest.user.id).seatNo, 2);
    // Supervisor cannot touch owner or another supervisor; ordinary user cannot moderate.
    r = await call(`/api/rooms/${roomId}/kick`, { method: "POST", token: mod.token, body: { userId: owner.user.id } }); assert.equal(r.status, 403);
    r = await call(`/api/rooms/${roomId}/supervisors`, { method: "POST", token: owner.token, body: { userId: other.user.id } }); assert.equal(r.status, 200);
    r = await call(`/api/rooms/${roomId}/kick`, { method: "POST", token: mod.token, body: { userId: other.user.id } }); assert.equal(r.status, 403);
    r = await call(`/api/rooms/${roomId}/kick`, { method: "POST", token: guest.token, body: { userId: other.user.id } }); assert.equal(r.status, 403);
    // Chat + duplicate protection + manager delete.
    r = await call(`/api/rooms/${roomId}/messages`, { method: "POST", token: guest.token, body: { body: "سلام" } }); assert.equal(r.status, 201);
    const messageId = r.data.message.id;
    r = await call(`/api/rooms/${roomId}/messages`, { method: "POST", token: guest.token, body: { body: "سلام" } }); assert.equal(r.status, 429);
    r = await call(`/api/rooms/${roomId}/messages/${messageId}/delete`, { method: "POST", token: mod.token, body: {} }); assert.equal(r.status, 200);
    // Concurrent identical gift requests: exactly one debit.
    const giftBody = { giftId: "star-princess", recipientId: guest.user.id, idempotencyKey: "same-gift-key" };
    const gifts = await Promise.all(Array.from({ length: 8 }, () => call(`/api/rooms/${roomId}/gifts`, { method: "POST", token: owner.token, body: giftBody })));
    assert.equal(gifts.filter((g) => g.status === 201).length, 1);
    assert.equal(gifts.filter((g) => g.data.duplicate).length, 7);
    r = await call("/api/wallet", { token: owner.token }); assert.equal(r.data.balance, 9900);
    r = await call("/api/wallet", { token: guest.token }); assert.equal(r.data.balance, 10100);
    // Ban prevents rejoin; unban restores it.
    r = await call(`/api/rooms/${roomId}/ban`, { method: "POST", token: mod.token, body: { userId: guest.user.id, reason: "test" } }); assert.equal(r.status, 200);
    r = await call(`/api/rooms/${roomId}/join`, { method: "POST", token: guest.token, body: { password: "secret" } }); assert.equal(r.status, 403);
    r = await call(`/api/rooms/${roomId}/unban`, { method: "POST", token: mod.token, body: { userId: guest.user.id } }); assert.equal(r.status, 200);
    r = await call(`/api/rooms/${roomId}/join`, { method: "POST", token: guest.token, body: { password: "secret" } }); assert.equal(r.status, 200);
    // SSE + WebRTC signaling relay (media itself is not claimed).
    const controller = new AbortController();
    const events = await fetch(`${base}/api/events`, { headers: { Authorization: `Bearer ${guest.token}` }, signal: controller.signal });
    assert.equal(events.status, 200);
    const reader = events.body.getReader(); const decoder = new TextDecoder(); let received = "";
    const reading = (async () => { while (!received.includes("webrtc_signal")) { const { value, done } = await reader.read(); if (done) break; received += decoder.decode(value); } })();
    r = await call(`/api/rooms/${roomId}/signal`, { method: "POST", token: owner.token, body: { toUserId: guest.user.id, type: "offer", payload: { sdp: "test" } } });
    assert.equal(r.status, 202);
    await Promise.race([reading, new Promise((_, reject) => setTimeout(() => reject(new Error("SSE signal timeout")), 3000))]);
    controller.abort();
    // Voice token honestly unavailable without SFU keys.
    r = await call(`/api/rooms/${roomId}/voice-token`, { method: "POST", token: owner.token, body: {} }); assert.equal(r.status, 501);

    // Private messages: persisted, authorized pair only, read marking.
    r = await call(`/api/users/${guest.user.id}/messages`, { method: "POST", token: owner.token, body: { body: "خاص حقيقي" } });
    assert.equal(r.status, 201);
    r = await call(`/api/users/${owner.user.id}/messages`, { token: guest.token });
    assert.equal(r.status, 200); assert.equal(r.data.messages.at(-1).body, "خاص حقيقي"); assert.ok(r.data.messages.at(-1).readAt);
    r = await call(`/api/users/${owner.user.id}/messages`, { method: "POST", token: owner.token, body: { body: "لنفسي" } });
    assert.equal(r.status, 400);
    // Reports: member creates, manager lists/reviews, member cannot list.
    r = await call(`/api/rooms/${roomId}/reports`, { method: "POST", token: guest.token, body: { targetUserId: other.user.id, reason: "إزعاج" } });
    assert.equal(r.status, 201); const reportId = r.data.reportId;
    r = await call(`/api/rooms/${roomId}/reports`, { token: guest.token }); assert.equal(r.status, 403);
    r = await call(`/api/rooms/${roomId}/reports`, { token: mod.token });
    assert.equal(r.status, 200); assert.equal(r.data.reports[0].id, reportId);
    r = await call(`/api/rooms/${roomId}/reports/${reportId}/review`, { method: "POST", token: mod.token, body: { status: "reviewed" } });
    assert.equal(r.status, 200);
    // Heartbeat restores/keeps presence and seat; admin move respects hierarchy.
    r = await call(`/api/rooms/${roomId}/seats/2/sit`, { method: "POST", token: guest.token, body: {} }); assert.equal(r.status, 200);
    r = await call(`/api/rooms/${roomId}/heartbeat`, { method: "POST", token: guest.token, body: {} });
    assert.equal(r.status, 200); assert.equal(r.data.me.seatNo, 2);
    r = await call(`/api/rooms/${roomId}/move-user`, { method: "POST", token: mod.token, body: { userId: guest.user.id, seatNo: 3 } });
    assert.equal(r.status, 200); assert.equal(r.data.seats.find((x) => x.userId === guest.user.id).seatNo, 3);
    r = await call(`/api/rooms/${roomId}/move-user`, { method: "POST", token: mod.token, body: { userId: owner.user.id, seatNo: 2 } });
    assert.equal(r.status, 403);
    // Seat-count edit adds real seats and refuses shrinking below occupied seat.
    r = await call(`/api/rooms/${roomId}`, { method: "PATCH", token: owner.token, body: { seatCount: 5 } });
    assert.equal(r.status, 200); assert.equal(r.data.room.seatCount, 5);
    r = await call(`/api/rooms/${roomId}`, { method: "PATCH", token: owner.token, body: { seatCount: 2 } });
    assert.equal(r.status, 409);
    // Voice config exposes mesh + configured STUN without inventing TURN.
    process.env.DREAM_STUN_URLS = "stun:example.org:3478";
    r = await call("/api/voice-config", { token: owner.token });
    assert.equal(r.status, 200); assert.equal(r.data.mode, "webrtc-mesh");
    assert.deepEqual(r.data.iceServers[0].urls, ["stun:example.org:3478"]);
    assert.equal(r.data.turnConfigured, false);
    delete process.env.DREAM_STUN_URLS;
    // Static whitelist: client served, env/server files not downloadable.
    let staticRes = await fetch(`${base}/server-client.js`); assert.equal(staticRes.status, 200);
    staticRes = await fetch(`${base}/.env.example`); assert.equal(staticRes.status, 404);
    staticRes = await fetch(`${base}/server/app.js`); assert.equal(staticRes.status, 404);
    // Audit API is manager-only and named.
    r = await call(`/api/rooms/${roomId}/audit`, { token: guest.token }); assert.equal(r.status, 403);
    r = await call(`/api/rooms/${roomId}/audit`, { token: mod.token });
    assert.equal(r.status, 200); assert.ok(r.data.audit.some((a) => a.action === "report.review" && a.actorName === "mod"));
    const auditCount = db.prepare("SELECT COUNT(*) c FROM audit_logs WHERE room_id=?").get(roomId).c;
    assert.ok(auditCount >= 8);
    console.log("Dream server multi-user tests passed");
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
}
main().then(() => process.exit(0)).catch((error) => { console.error(error); process.exit(1); });
