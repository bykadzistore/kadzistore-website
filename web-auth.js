(() => {
  "use strict";

  const API = "/api/web";
  const WEB_USER_KEY = "kds_web_profile_cache";
  const telegramApp = window.Telegram && window.Telegram.WebApp;
  const telegramInitData = typeof telegramApp?.initData === "string"
    ? telegramApp.initData.trim()
    : "";
  const isTelegramMiniApp = telegramInitData.length > 0;

  window.__kdsWebMode = !isTelegramMiniApp;
  window.__kdsWebUser = null;
  window.__kdsWebAuthenticated = false;
  window.__kdsWebLegalAccepted = false;
  window.__kdsWebIsAdmin = false;

  // A real Telegram Mini App must keep its native, signed initData flow.
  // Do not start the website OIDC check inside Telegram.
  if (isTelegramMiniApp) {
    document.documentElement.classList.remove("kds-web-pending");
    window.__kdsWebReady = Promise.resolve(null);
    return;
  }

  const domReady = document.readyState === "loading"
    ? new Promise(resolve => document.addEventListener("DOMContentLoaded", resolve, { once: true }))
    : Promise.resolve();

  const nativeFetch = window.fetch.bind(window);
  const AUTH_ENDPOINT = /\/api\/web\/auth\/(?:me|start|callback|accept-legal|logout)(?:[/?#]|$)/;
  let bootDismissPromise = null;

  const fetchWithTimeout = async (url, init = {}, timeoutMs = 12000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await nativeFetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  const dismissBoot = () => {
    if (bootDismissPromise) return bootDismissPromise;
    bootDismissPromise = (async () => {
      const boot = document.getElementById("kdsBoot");
      if (!boot) return;
      const started = Number(window.__kdsBootStartedAt || performance.now());
      const remaining = Math.max(0, 1150 - (performance.now() - started));
      if (remaining) await new Promise(resolve => setTimeout(resolve, remaining));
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

    const app = document.getElementById("app");
    const nav = document.querySelector(".nav");
    const gate = document.getElementById("gate");
    const gateMessage = document.getElementById("kdsWebGateMessage");
    const legal = document.getElementById("kdsWebLegalOverlay");

    if (app) app.style.display = "none";
    if (nav) nav.style.display = "none";
    if (legal) { legal.hidden = true; legal.style.display = "none"; }
    if (gate) { gate.hidden = false; gate.style.display = "flex"; }
    if (gateMessage && message) gateMessage.textContent = message;
    void dismissBoot();
  };

  // Keep store requests behind website Telegram OIDC + legal consent.
  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : (input?.url || "");
    if (
      window.__kdsWebMode &&
      !AUTH_ENDPOINT.test(url) &&
      (/supabase\.co/i.test(url) || /\/api\/web\/(?:store|marketplace|admin)(?:[/?#]|$)/.test(url))
    ) {
      await window.__kdsWebReady;
      if (!window.__kdsWebAuthenticated || !window.__kdsWebLegalAccepted) {
        return new Response(JSON.stringify({ error: "TELEGRAM_LOGIN_REQUIRED" }), {
          status: 401,
          headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
        });
      }
    }
    return nativeFetch(input, init);
  };

  window.__kdsWebReady = (async () => {
    await domReady;
    const app = document.getElementById("app");
    const nav = document.querySelector(".nav");
    const gate = document.getElementById("gate");
    const legal = document.getElementById("kdsWebLegalOverlay");

    try {
      const response = await fetchWithTimeout(`${API}/auth/me`, {
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Accept": "application/json" }
      });
      const data = await response.json().catch(() => ({}));

      if (response.status === 401 || data.authenticated !== true || !data.user) {
        showGate("Чтобы открыть KADZI STORE, сначала подтверди вход через Telegram.");
        return null;
      }
      if (!response.ok) {
        throw new Error(data.error || `HTTP ${response.status}`);
      }

      window.__kdsWebUser = data.user;
      window.__kdsWebAuthenticated = true;
      window.__kdsWebIsAdmin = data.is_admin === true;
      window.__kdsWebLegalAccepted = data.legal_accepted === true;
      try { localStorage.setItem(WEB_USER_KEY, JSON.stringify(data.user)); } catch (_) {}

      if (gate) { gate.hidden = true; gate.style.display = "none"; }
      document.documentElement.classList.remove("kds-web-pending");

      if (!window.__kdsWebLegalAccepted && !legal) {
        showGate("Сессия найдена, но экран подтверждения документов не загрузился. Войди через Telegram ещё раз.");
        return null;
      }

      if (window.__kdsWebLegalAccepted) {
        if (app) app.style.display = "block";
        if (nav) nav.style.display = "";
        if (legal) { legal.hidden = true; legal.style.display = "none"; }
      } else {
        if (app) app.style.display = "none";
        if (nav) nav.style.display = "none";
        if (legal) { legal.hidden = false; legal.style.display = "grid"; }
        await dismissBoot();
      }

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
            await fetchWithTimeout(`${API}/auth/logout`, {
              method: "POST",
              credentials: "same-origin",
              headers: { "Content-Type": "application/json" }
            }, 15000);
          } finally {
            location.reload();
          }
        });
        profile.appendChild(button);
      }

      return data.user;
    } catch (error) {
      const timedOut = error?.name === "AbortError";
      showGate(timedOut
        ? "Проверка входа заняла слишком много времени. Попробуй войти через Telegram ещё раз."
        : "Не удалось проверить вход. Проверь соединение и попробуй ещё раз.");
      return null;
    }
  })();

  const setLoginStatus = (message) => {
    ["kdsWebLoginMessage", "kdsWebGateLoginStatus"].forEach(id => {
      const node = document.getElementById(id);
      if (node) node.textContent = message;
    });
  };

  const startLogin = async () => {
    const buttons = [
      document.getElementById("kdsWebLoginButton"),
      document.getElementById("kdsWebGateLoginButton")
    ].filter(Boolean);
    buttons.forEach(button => { button.disabled = true; });
    setLoginStatus("Подготавливаем защищённый вход…");

    try {
      const response = await fetchWithTimeout(`${API}/auth/start`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "Accept": "application/json" }
      }, 15000);
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.auth_url) {
        throw new Error(data.error || `Не удалось начать вход (HTTP ${response.status})`);
      }
      location.href = data.auth_url;
    } catch (error) {
      buttons.forEach(button => { button.disabled = false; });
      setLoginStatus(error?.name === "AbortError"
        ? "Сервер входа не ответил вовремя. Попробуй ещё раз."
        : (error.message === "WEB_AUTH_NOT_CONFIGURED"
          ? "Вход через Telegram ещё не настроен. Проверь OIDC в BotFather и Supabase."
          : (error.message || "Ошибка входа. Попробуй ещё раз.")));
    }
  };

  window.kdsStartWebLogin = startLogin;

  const bindControls = () => {
    ["kdsWebLoginButton", "kdsWebGateLoginButton"].forEach(id => {
      const button = document.getElementById(id);
      if (button && !button.dataset.kdsBound) {
        button.dataset.kdsBound = "1";
        button.addEventListener("click", startLogin);
      }
    });

    const accept = document.getElementById("kdsWebAcceptLegal");
    const agree = document.getElementById("kdsWebLegalCheckbox");
    const message = document.getElementById("kdsWebLegalMessage");
    if (accept && !accept.dataset.kdsBound) {
      accept.dataset.kdsBound = "1";
      accept.addEventListener("click", async () => {
        if (!agree?.checked) {
          if (message) message.textContent = "Подтверди ознакомление с документами KADZI STORE.";
          return;
        }
        accept.disabled = true;
        if (message) message.textContent = "Сохраняем согласие…";
        try {
          const response = await fetchWithTimeout(`${API}/auth/accept-legal`, {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json", "Accept": "application/json" },
            body: JSON.stringify({ accepted: true })
          }, 15000);
          const data = await response.json().catch(() => ({}));
          if (!response.ok || data.success !== true) {
            throw new Error(data.error || "Не удалось сохранить согласие.");
          }
          window.__kdsWebLegalAccepted = true;
          if (message) message.textContent = "Согласие сохранено. Открываем магазин…";
          location.reload();
        } catch (error) {
          if (message) message.textContent = error?.name === "AbortError"
            ? "Сервер не ответил вовремя. Попробуй ещё раз."
            : (error.message || "Не удалось сохранить согласие.");
          accept.disabled = false;
        }
      });
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindControls, { once: true });
  } else {
    bindControls();
  }
})();
