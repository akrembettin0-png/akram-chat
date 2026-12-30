"use strict";
// Gradual real-server integration: account/session only in phase 1.
// Existing local rooms stay untouched until their server screens are complete.
(function () {
  const $ = (s) => document.querySelector(s);
  const button = $("#serverAccountButton"), overlay = $("#serverAccountOverlay"), status = $("#serverAccountStatus");
  if (!button || !overlay) return;
  let user = null;
  async function api(path, options = {}) {
    const res = await fetch(path, { credentials: "same-origin", headers: { "Content-Type": "application/json" }, ...options });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || "تعذر الاتصال بالسيرفر");
    return data;
  }
  function render(message) {
    button.textContent = user ? user.displayName : "حساب السيرفر";
    $("#serverLogoutButton").hidden = !user;
    status.textContent = message || (user ? `مسجل كـ ${user.displayName} (${user.email})` : "سجل دخولك أو أنشئ حساباً حقيقياً على السيرفر.");
  }
  async function refresh() {
    try {
      const health = await api("/api/health");
      try { user = (await api("/api/me")).user; } catch (_) { user = null; }
      render(user ? undefined : `السيرفر يعمل (${health.realtime}). سجل دخولك أو أنشئ حساباً.`);
    } catch (_) {
      user = null;
      render("السيرفر غير متصل. شغّل التطبيق عبر npm start بدل فتح الملف مباشرة.");
    }
  }
  button.addEventListener("click", () => { overlay.hidden = false; refresh(); });
  $("#serverAccountClose").addEventListener("click", () => { overlay.hidden = true; });
  overlay.addEventListener("click", (event) => { if (event.target === overlay) overlay.hidden = true; });
  async function submit(path) {
    const body = { displayName: $("#serverDisplayName").value.trim(), email: $("#serverEmail").value.trim(), password: $("#serverPassword").value };
    try { const data = await api(path, { method: "POST", body: JSON.stringify(body) }); user = data.user; render(); }
    catch (error) { render(error.message); }
  }
  $("#serverAccountForm").addEventListener("submit", (event) => { event.preventDefault(); submit("/api/auth/login"); });
  $("#serverRegisterButton").addEventListener("click", () => submit("/api/auth/register"));
  $("#serverLogoutButton").addEventListener("click", async () => {
    try { await api("/api/auth/logout", { method: "POST", body: "{}" }); } catch (_) {}
    user = null; render();
  });
  window.DreamServer = { api, refresh, get user() { return user; } };
  refresh();
})();
