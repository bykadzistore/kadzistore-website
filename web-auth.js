(() => {
  const API = "/api/web";
  const PRIVACY_URL = "https://telegra.ph/Politika-konfidencialnosti-KADZI-STORE-11-20-5";
  const TERMS_URL = "https://telegra.ph/Polzovatelskoe-soglashenie-KADZI-STORE-11-20-6";
  const WEB_USER_KEY = "kds_web_profile_cache";
  window.__kdsWebMode = true;
  window.__kdsWebUser = null;
  window.__kdsWebAuthenticated = false;
  window.__kdsWebLegalAccepted = false;

  const byId = (id) => document.getElementById(id);
  const setLoginMessage = (message) => {
    const node = byId("kdsWebLoginMessage");
    if (node) node.textContent = message || "";
  };
  const showLegal = () => {
    const overlay = byId("kdsWebLegalOverlay");
    if (overlay) { overlay.hidden = false; overlay.style.display = "grid"; }
  };

  async function startLogin() {
    if (window.__kdsWebAuthenticated) {
      if (!window.__kdsWebLegalAccepted) showLegal();
      else { location.hash = "profile"; document.querySelector('[data-go="profile"]')?.click(); }
      return;
    }
    const button = byId("kdsWebLoginButton");
    if (button) button.disabled = true;
    setLoginMessage("Подготавливаем защищённый вход через Telegram…");
    try {
      const response = await fetch(`${API}/auth/start`, {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" }
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.auth_url) throw new Error(data.error || "Не удалось начать вход");
      location.href = data.auth_url;
    } catch (error) {
      if (button) button.disabled = false;
      setLoginMessage(error.message === "WEB_AUTH_NOT_CONFIGURED"
        ? "Вход через Telegram ещё не настроен. Обратись к администратору."
        : (error.message || "Ошибка входа. Попробуй ещё раз."));
    }
  }
  window.kdsStartWebLogin = startLogin;

  window.__kdsWebReady = (async () => {
    const gate = byId("gate");
    const app = byId("app");
    const nav = document.querySelector(".nav");
    const legal = byId("kdsWebLegalOverlay");
    // The website is public: never replace the store with a Telegram login gate.
    if (gate) { gate.hidden = true; gate.style.display = "none"; }
    if (app) app.style.display = "block";
    if (nav) nav.style.display = "";

    try {
      const response = await fetch(`${API}/auth/me`, {
        credentials: "same-origin", cache: "no-store"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.authenticated !== true || !data.user) {
        window.__kdsWebAuthenticated = false;
        window.__kdsWebUser = null;
        const button = byId("kdsWebLoginButton");
        if (button) button.textContent = "Войти через Telegram";
        try { localStorage.removeItem(WEB_USER_KEY); } catch (_) {}
        return null;
      }

      window.__kdsWebAuthenticated = true;
      window.__kdsWebUser = data.user;
      window.__kdsWebIsAdmin = data.is_admin === true;
      window.__kdsWebLegalAccepted = data.legal_accepted === true;
      try { localStorage.setItem(WEB_USER_KEY, JSON.stringify(data.user)); } catch (_) {}

      const query = new URLSearchParams(location.search);
      const lot = query.get("lot") || query.get("listing") || "";
      const startParam = /^([0-9a-f-]{36})$/i.test(lot) ? `lot_${lot}` : "";
      const webApp = {
        initData: "kds-web-session",
        initDataUnsafe: { user: {
          id: Number(data.user.telegram_user_id),
          first_name: data.user.first_name || "KADZI",
          ...(data.user.username ? { username: data.user.username } : {})
        }, ...(startParam ? { start_param: startParam } : {}) },
        ready() {}, expand() {},
        openTelegramLink(url) { window.open(url, "_blank", "noopener,noreferrer"); },
        openLink(url) { window.open(url, "_blank", "noopener,noreferrer"); }
      };
      window.Telegram = window.Telegram || {};
      try { window.Telegram.WebApp = webApp; }
      catch (_) { Object.defineProperty(window.Telegram, "WebApp", { value: webApp, configurable: true }); }

      const button = byId("kdsWebLoginButton");
      if (button) button.textContent = "Аккаунт";
      if (legal && !window.__kdsWebLegalAccepted) showLegal();

      const profile = byId("profile");
      if (profile && !byId("kdsWebLogoutButton")) {
        const logout = document.createElement("button");
        logout.id = "kdsWebLogoutButton";
        logout.type = "button";
        logout.className = "btn ghost";
        logout.textContent = "Выйти из аккаунта";
        logout.style.margin = "14px 0 4px";
        logout.addEventListener("click", async () => {
          logout.disabled = true;
          try {
            await fetch(`${API}/auth/logout`, {
              method: "POST", credentials: "same-origin",
              headers: { "Content-Type": "application/json" }
            });
          } finally { location.reload(); }
        });
        profile.appendChild(logout);
      }
      return data.user;
    } catch (error) {
      // An unavailable auth check must not make the public catalogue inaccessible.
      window.__kdsWebAuthenticated = false;
      window.__kdsWebUser = null;
      setLoginMessage("Не удалось проверить сессию. Витрина доступна; попробуй войти позже.");
      console.warn("KADZI web session check failed:", error?.message || error);
      return null;
    }
  })();

  const bindControls = () => {
    const start = byId("kdsWebLoginButton");
    const accept = byId("kdsWebAcceptLegal");
    const agree = byId("kdsWebLegalCheckbox");
    if (start && !start.dataset.kdsBound) {
      start.dataset.kdsBound = "1";
      start.addEventListener("click", startLogin);
    }
    if (accept && !accept.dataset.kdsBound) {
      accept.dataset.kdsBound = "1";
      accept.addEventListener("click", async () => {
        if (!agree?.checked) { alert("Подтверди согласие с документами KADZI STORE."); return; }
        accept.disabled = true;
        try {
          const response = await fetch(`${API}/auth/accept-legal`, {
            method: "POST", credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ accepted: true })
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.error || "Не удалось сохранить согласие");
          window.__kdsWebLegalAccepted = true;
          const overlay = byId("kdsWebLegalOverlay");
          if (overlay) { overlay.hidden = true; overlay.style.display = "none"; }
          location.reload();
        } catch (error) {
          alert(error.message || "Не удалось сохранить согласие. Повтори попытку.");
          accept.disabled = false;
        }
      });
    }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bindControls, { once: true });
  else bindControls();
})();
