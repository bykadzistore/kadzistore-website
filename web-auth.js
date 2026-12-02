(() => {
  const API = "/api/web";
  const WEB_USER_KEY = "kds_web_profile_cache";
  window.__kdsWebMode = true;
  window.__kdsWebUser = null;
  window.__kdsWebAuthenticated = false;
  window.__kdsWebLegalAccepted = false;

  const nativeFetch = window.fetch.bind(window);
  const isAuthEndpoint = (url) => /\/api\/web\/auth\/(me|start|accept-legal|logout)(?:\?|$)/.test(url);

  // Hold all store/API traffic until Telegram login AND legal consent are complete.
  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : (input?.url || "");
    if (window.__kdsWebMode && !isAuthEndpoint(url) && /supabase\.co|\/api\/web\/store/.test(url)) {
      await window.__kdsWebReady;
      if (!window.__kdsWebAuthenticated || !window.__kdsWebLegalAccepted) {
        return new Response(JSON.stringify({ error: "TELEGRAM_LOGIN_REQUIRED" }), {
          status: 401,
          headers: { "Content-Type": "application/json" }
        });
      }
    }
    return nativeFetch(input, init);
  };

  window.__kdsWebReady = (async () => {
    const gate = document.getElementById("gate");
    const app = document.getElementById("app");
    const nav = document.querySelector(".nav");
    const legal = document.getElementById("kdsWebLegalOverlay");
    const gateMessage = document.getElementById("kdsWebGateMessage");

    let bootDismissPromise = null;
    const dismissBoot = () => {
      if (bootDismissPromise) return bootDismissPromise;
      bootDismissPromise = (async () => {
        const started = Number(window.__kdsBootStartedAt || performance.now());
        const remaining = Math.max(0, 1150 - (performance.now() - started));
        if (remaining) await new Promise(resolve => setTimeout(resolve, remaining));
        const boot = document.getElementById("kdsBoot");
        if (!boot) return;
        boot.classList.add("kdsBootOut");
        await new Promise(resolve => setTimeout(resolve, 700));
        boot.remove();
      })();
      return bootDismissPromise;
    };

    const showGate = (message) => {
      window.__kdsWebAuthenticated = false;
      window.__kdsWebLegalAccepted = false;
      document.documentElement.classList.remove("kds-web-pending");
      if (app) app.style.display = "none";
      if (nav) nav.style.display = "none";
      if (gate) { gate.hidden = false; gate.style.display = "flex"; }
      if (gateMessage && message) gateMessage.textContent = message;
      void dismissBoot();
    };

    try {
      const response = await nativeFetch(`${API}/auth/me`, {
        credentials: "same-origin",
        cache: "no-store"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.authenticated !== true || !data.user) {
        showGate("Чтобы открыть KADZI STORE, сначала подтверди вход через Telegram.");
        return null;
      }

      window.__kdsWebUser = data.user;
      window.__kdsWebAuthenticated = true;
      window.__kdsWebIsAdmin = data.is_admin === true;
      window.__kdsWebLegalAccepted = data.legal_accepted === true;
      try { localStorage.setItem(WEB_USER_KEY, JSON.stringify(data.user)); } catch (_) {}

      const query = new URLSearchParams(location.search);
      const lot = query.get("lot") || query.get("listing") || "";
      const startParam = /^([0-9a-f-]{36})$/i.test(lot) ? `lot_${lot}` : "";
      const webApp = {
        initData: "kds-web-session",
        initDataUnsafe: {
          user: {
            id: Number(data.user.telegram_user_id),
            first_name: data.user.first_name || "KADZI",
            username: data.user.username || undefined
          },
          ...(startParam ? { start_param: startParam } : {})
        },
        ready() {}, expand() {},
        openTelegramLink(url) { window.open(url, "_blank", "noopener,noreferrer"); },
        openLink(url) { window.open(url, "_blank", "noopener,noreferrer"); }
      };
      window.Telegram = window.Telegram || {};
      try { window.Telegram.WebApp = webApp; }
      catch (_) { Object.defineProperty(window.Telegram, "WebApp", { value: webApp, configurable: true }); }

      if (gate) { gate.hidden = true; gate.style.display = "none"; }
      if (app) app.style.display = window.__kdsWebLegalAccepted ? "block" : "none";
      if (nav) nav.style.display = window.__kdsWebLegalAccepted ? "" : "none";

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
          try {
            await nativeFetch(`${API}/auth/logout`, {
              method: "POST", credentials: "same-origin",
              headers: { "Content-Type": "application/json" }
            });
          } finally { location.reload(); }
        });
        profile.appendChild(button);
      }
      if (legal && !window.__kdsWebLegalAccepted) {
        document.documentElement.classList.remove("kds-web-pending");
        await dismissBoot();
        legal.hidden = false;
        legal.style.display = "grid";
      }
      return data.user;
    } catch (_) {
      showGate("Не удалось проверить вход. Проверь соединение и обнови страницу.");
      return null;
    }
  })();

  const bindControls = () => {
    const loginButtons = [
      document.getElementById("kdsWebLoginButton"),
      document.getElementById("kdsWebGateLoginButton")
    ].filter(Boolean);
    const accept = document.getElementById("kdsWebAcceptLegal");
    const agree = document.getElementById("kdsWebLegalCheckbox");
    const loginMessages = [
      document.getElementById("kdsWebLoginMessage"),
      document.getElementById("kdsWebGateLoginStatus")
    ].filter(Boolean);

    const startLogin = async () => {
      loginButtons.forEach(button => { button.disabled = true; });
      loginMessages.forEach(node => { node.textContent = "Подготавливаем защищённый вход…"; });
      try {
        const response = await nativeFetch(`${API}/auth/start`, {
          method: "POST", credentials: "same-origin",
          headers: { "Content-Type": "application/json" }
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.auth_url) throw new Error(data.error || "Не удалось начать вход");
        location.href = data.auth_url;
      } catch (error) {
        loginButtons.forEach(button => { button.disabled = false; });
        const message = error.message === "WEB_AUTH_NOT_CONFIGURED"
          ? "Вход через Telegram ещё не настроен. Администратору нужно подключить OIDC в BotFather и Supabase."
          : (error.message || "Ошибка входа. Попробуй ещё раз.");
        loginMessages.forEach(node => { node.textContent = message; });
      }
    };
    loginButtons.forEach(button => {
      if (!button.dataset.kdsBound) {
        button.dataset.kdsBound = "1";
        button.addEventListener("click", startLogin);
      }
    });

    if (accept && !accept.dataset.kdsBound) {
      accept.dataset.kdsBound = "1";
      accept.addEventListener("click", async () => {
        if (!agree?.checked) { alert("Подтверди согласие с документами KADZI STORE."); return; }
        accept.disabled = true;
        try {
          const response = await nativeFetch(`${API}/auth/accept-legal`, {
            method: "POST", credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ accepted: true })
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.error || "Не удалось сохранить согласие");
          window.__kdsWebLegalAccepted = true;
          const overlay = document.getElementById("kdsWebLegalOverlay");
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
