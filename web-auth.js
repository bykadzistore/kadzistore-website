(() => {
  const API = "/api/web";
  const PRIVACY_URL = "https://telegra.ph/Politika-konfidencialnosti-KADZI-STORE-11-20-5";
  const TERMS_URL = "https://telegra.ph/Polzovatelskoe-soglashenie-KADZI-STORE-11-20-6";
  const WEB_USER_KEY = "kds_web_profile_cache";
  window.__kdsWebMode = true;
  window.__kdsWebUser = null;
  window.__kdsWebLegalAccepted = false;
  window.__kdsWebReady = (async () => {
    const gate = document.getElementById("gate");
    const boot = document.getElementById("kdsBoot");
    const app = document.getElementById("app");
    const nav = document.querySelector(".nav");
    const legal = document.getElementById("kdsWebLegalOverlay");
    const loginButton = document.getElementById("kdsWebLoginButton");
    const gateMessage = document.getElementById("kdsWebGateMessage");
    const showGate = (message) => {
      if (boot) boot.hidden = true;
      if (app) app.style.display = "none";
      if (nav) nav.style.display = "none";
      if (gate) gate.style.display = "flex";
      if (gateMessage && message) gateMessage.textContent = message;
    };
    try {
      const response = await fetch(`${API}/auth/me`, { credentials: "same-origin", cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.authenticated !== true || !data.user) {
        showGate("Войди через Telegram, чтобы открыть магазин, личный кабинет и маркетплейс.");
        return null;
      }
      window.__kdsWebUser = data.user;
      window.__kdsWebIsAdmin = data.is_admin === true;
      window.__kdsWebLegalAccepted = data.legal_accepted === true;
      try { localStorage.setItem(WEB_USER_KEY, JSON.stringify(data.user)); } catch (_) {}
      const query = new URLSearchParams(location.search);
      const lot = query.get("lot") || query.get("listing") || "";
      const startParam = /^([0-9a-f-]{36})$/i.test(lot) ? `lot_${lot}` : "";
      const webApp = {
        initData: "kds-web-session",
        initDataUnsafe: { user: { id: Number(data.user.telegram_user_id), first_name: data.user.first_name || "KADZI", username: data.user.username || undefined }, ...(startParam ? { start_param: startParam } : {}) },
        ready() {}, expand() {},
        openTelegramLink(url) { window.open(url, "_blank", "noopener,noreferrer"); },
        openLink(url) { window.open(url, "_blank", "noopener,noreferrer"); }
      };
      window.Telegram = window.Telegram || {};
      try { window.Telegram.WebApp = webApp; } catch (_) { Object.defineProperty(window.Telegram, "WebApp", { value: webApp, configurable: true }); }
      if (boot) boot.hidden = true;
      if (app) app.style.display = window.__kdsWebLegalAccepted ? "block" : "none";
      if (nav) nav.style.display = window.__kdsWebLegalAccepted ? "" : "none";
      if (gate) gate.style.display = "none";
      const profile = document.getElementById("profile");
      if (profile && !document.getElementById("kdsWebLogoutButton")) {
        const button = document.createElement("button");
        button.id = "kdsWebLogoutButton";
        button.type = "button";
        button.className = "btn ghost";
        button.textContent = "Выйти из аккаунта";
        button.style.margin = "14px 0 4px";
        button.addEventListener("click", async () => {
          button.disabled = true;
          try { await fetch(`${API}/auth/logout`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" } }); }
          finally { location.reload(); }
        });
        profile.appendChild(button);
      }
      if (legal && data.legal_accepted !== true) { legal.hidden = false; legal.style.display = "grid"; }
      return data.user;
    } catch (error) {
      showGate("Не удалось проверить вход. Проверь соединение и обнови страницу.");
      return null;
    }
  })();

  const bindControls = () => {
    const start = document.getElementById("kdsWebLoginButton");
    const accept = document.getElementById("kdsWebAcceptLegal");
    const agree = document.getElementById("kdsWebLegalCheckbox");
    const loginMessage = document.getElementById("kdsWebLoginMessage");
    if (start && !start.dataset.kdsBound) { start.dataset.kdsBound = "1"; start.addEventListener("click", async () => {
      start.disabled = true;
      if (loginMessage) loginMessage.textContent = "Подготавливаем защищённый вход…";
      try {
        const response = await fetch(`${API}/auth/start`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" } });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.auth_url) throw new Error(data.error || "Не удалось начать вход");
        location.href = data.auth_url;
      } catch (error) {
        start.disabled = false;
        if (loginMessage) loginMessage.textContent = error.message === "WEB_AUTH_NOT_CONFIGURED"
          ? "Вход через Telegram ещё не настроен. Администратору нужно подключить OIDC в BotFather и Supabase."
          : (error.message || "Ошибка входа. Попробуй ещё раз.");
      }
    }); }
    if (accept && !accept.dataset.kdsBound) { accept.dataset.kdsBound = "1"; accept.addEventListener("click", async () => {
      if (!agree?.checked) { alert("Подтверди согласие с документами KADZI STORE."); return; }
      accept.disabled = true;
      try {
        const response = await fetch(`${API}/auth/accept-legal`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accepted: true }) });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Не удалось сохранить согласие");
        const overlay = document.getElementById("kdsWebLegalOverlay");
        window.__kdsWebLegalAccepted = true;
        if (overlay) { overlay.hidden = true; overlay.style.display = "none"; }
        location.reload();
      } catch (error) {
        alert(error.message || "Не удалось сохранить согласие. Повтори попытку.");
        accept.disabled = false;
      }
    }); }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bindControls, { once: true });
  else bindControls();
})();
