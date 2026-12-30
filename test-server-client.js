"use strict";
const fs = require("node:fs");
const assert = require("node:assert/strict");
const client = fs.readFileSync("server-client.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");
const css = fs.readFileSync("styles.css", "utf8");
const app = fs.readFileSync("app.js", "utf8");

// The server UI must call the real API, not localStorage/demo data.
for (const endpoint of [
  "/api/health", "/api/me", "/api/auth/login", "/api/auth/register", "/api/auth/logout",
  "/api/rooms", "/join", "/leave", "/heartbeat", "/mic-requests", "/messages",
  "/gifts", "/api/wallet", "/api/notifications", "/api/events", "/signal",
  "/voice-config", "/voice-token", "/reports", "/audit", "/supervisors",
  "/transfer-owner", "/move-user", "/follow", "/api/users/"
]) assert.ok(client.includes(endpoint), `server client missing endpoint ${endpoint}`);
assert.ok(!/localStorage\.setItem\([^)]*(room|wallet|chat|gift)/i.test(client), "server data must not be stored locally");
assert.ok(client.includes('localStorage.setItem("dream-mode"'), "only mode preference is local");

// Real voice publishing guards and audio constraints.
for (const needle of [
  "new RTCPeerConnection", "addTransceiver(\"audio\"", "replaceTrack(null)",
  "echoCancellation:true", "noiseSuppression:true", "autoGainControl:true",
  "canPublish()", "adminMuted", "EventSource(\"/api/events\")",
  "webrtc_signal", "private_message", "room_state", "idempotencyKey:crypto.randomUUID()"
]) assert.ok(client.includes(needle), `voice/client guard missing ${needle}`);
assert.ok(!client.includes("فاز ب"), "game-win messages must not be sent to server chat");
assert.ok(client.includes('muted:action==="admin-mute"?!m.adminMuted:undefined'), "admin unmute must send muted:false to the server");

// HTML/CSS hooks for server mode while preserving local standalone mode.
for (const id of ["serverModeButton", "serverPanelOverlay", "serverProfileSaveButton", "newRoomSeatCount", "settingsRoomSeatCount"])
  assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
assert.ok(html.includes('src="server-client.js"') || html.includes("server-client.js"));
assert.ok(css.includes('body[data-server-mode="true"]'));
assert.ok(html.includes("maximum-scale=1, user-scalable=no"), "app viewport must not pinch-zoom");
assert.ok(css.includes("touch-action:pan-x pan-y"), "touch gestures must pan/scroll without pinch zoom");
assert.ok(css.includes("Final side-fit pass") && css.includes("width:100vw;max-width:100vw"), "mobile side-fit overrides missing");
for (const guard of ["gesturestart", "event.touches.length > 1", "dblclick", "event.ctrlKey"])
  assert.ok(html.includes(guard), `zoom guard missing ${guard}`);
assert.ok(app.includes("window.DreamLocal"), "local bridge missing");
assert.ok(app.includes("enterRoomShell") && app.includes("openGames"), "screen bridge incomplete");

console.log("Dream server-client checks passed");

assert.ok(app.includes("requestDreamMicrophone") && app.includes("microphoneErrorMessage"), "microphone fallback/diagnostics missing");
assert.ok(client.includes("الميكروفون يحتاج HTTPS"), "server microphone secure-context guidance missing");
