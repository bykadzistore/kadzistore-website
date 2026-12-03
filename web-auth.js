(() => {
  'use strict';
  const SUPABASE_URL = 'https://vpuaihznkswrpsqxgcvm.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_MwVrOiMsgKJU5XBNaAsy_Q_xeE-kY9P';
  const PRIVACY_VERSION = '2026-12-02-2';
  const AGREEMENT_VERSION = '2026-12-02-1';
  const KDS_WEB_URL = `${SUPABASE_URL}/functions/v1/kds-web`;
  const app = document.getElementById('app');
  const gate = document.getElementById('gate');
  const boot = document.getElementById('kdsBoot');
  const getLegalOverlay = () => document.getElementById('kdsWebLegalOverlay');
  const statusNode = document.getElementById('kdsAuthStatus');
  const form = document.getElementById('kdsAuthForm');
  const submit = document.getElementById('kdsAuthSubmit');
  const usernameWrap = document.getElementById('kdsAuthUsernameWrap');
  const legalWrap = document.getElementById('kdsAuthLegalWrap');
  const googleButton = document.getElementById('kdsAuthGoogle');
  let switchButton = document.getElementById('kdsAuthSwitch');
  const title = document.getElementById('kdsAuthTitle');
  const gateMessage = document.getElementById('kdsWebGateMessage');
  const usernameStep = document.getElementById('kdsUsernameStep');
  // Keep registration available if an older cached index is still served.
  if (!switchButton && gate) {
    switchButton = document.createElement('button');
    switchButton.id = 'kdsAuthSwitch';
    switchButton.type = 'button';
    switchButton.textContent = 'Нет аккаунта? Зарегистрироваться';
    switchButton.style.cssText = 'display:block;width:100%;margin:12px auto 0;background:none;border:0;color:#ff8798;font-weight:750';
    const authForm = document.getElementById('kdsAuthForm');
    if (authForm) authForm.insertAdjacentElement('afterend', switchButton);
    else gate.querySelector('.gatebox')?.appendChild(switchButton);
  }
  const nativeFetch = window.fetch.bind(window);
  let mode = 'login';
  let session = null;
  let profile = null;
  window.__kdsAuthReady = Promise.resolve(null);
  window.__kdsWebMode = true;
  window.__kdsWebAuthenticated = false;
  window.__kdsWebLegalAccepted = false;

  // The store UI still uses a small Telegram WebApp compatibility surface for links/layout only.
  // No Telegram identity or initData is used for website registration, login, or API access.
  const webAppShim = {
    initData: '',
    initDataUnsafe: { user: { id: 0, first_name: 'KADZI User' } },
    platform: 'web',
    version: '7.0',
    isExpanded: true,
    ready() {}, expand() {}, close() { history.back(); },
    openLink(url) { window.open(url, '_blank', 'noopener,noreferrer'); },
    openTelegramLink(url) { window.open(url, '_blank', 'noopener,noreferrer'); }
  };
  window.Telegram = window.Telegram || {};
  try { window.Telegram.WebApp = webAppShim; }
  catch (_) { Object.defineProperty(window.Telegram, 'WebApp', { value: webAppShim, configurable: true }); }

  const showStatus = (message, error = false) => {
    if (!statusNode) return;
    statusNode.textContent = message || '';
    statusNode.style.color = error ? '#ff8798' : '#aab2c1';
  };
  const hideBoot = () => { if (boot) boot.hidden = true; };
  const showGate = (message = 'Войди или создай аккаунт KADZI STORE.') => {
    if (!session?.access_token) { window.__kdsWebAuthenticated = false; window.__kdsWebLegalAccepted = false; }
    const legalOverlay = getLegalOverlay();
    if (legalOverlay) { legalOverlay.hidden = true; legalOverlay.style.display = 'none'; }
    if (gate) { gate.hidden = false; gate.style.display = 'flex'; }
    document.body.classList.add('kds-auth-dialog-open');
    if (gateMessage) gateMessage.textContent = message;
    document.documentElement.classList.remove('kds-web-pending');
    hideBoot();
  };
  const hideGate = () => {
    if (gate) { gate.hidden = true; gate.style.display = 'none'; }
    document.body.classList.remove('kds-auth-dialog-open');
    if (app) app.style.display = 'block';
    const nav = document.querySelector('.nav');
    if (nav) nav.style.display = '';
    document.documentElement.classList.remove('kds-web-pending');
    hideBoot();
    addGuestLoginButton();
  };
  const closeAuthButton = document.getElementById('kdsAuthClose');
  if (closeAuthButton) closeAuthButton.addEventListener('click', hideGate);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && gate && !gate.hidden) hideGate();
  });
  function addGuestLoginButton() {
    const actions = document.querySelector('.header-actions');
    if (!actions) return;
    let loginButton = document.getElementById('kdsWebLoginButton');
    if (!loginButton) {
      loginButton = document.createElement('button');
      loginButton.id = 'kdsWebLoginButton';
      loginButton.type = 'button';
      loginButton.className = 'kds-web-login';
      loginButton.textContent = 'Войти';
      const currency = document.getElementById('currencyToggle');
      actions.insertBefore(loginButton, currency || actions.firstChild);
    }
    let registerButton = document.getElementById('kdsWebRegisterButton');
    if (!registerButton) {
      registerButton = document.createElement('button');
      registerButton.id = 'kdsWebRegisterButton';
      registerButton.type = 'button';
      registerButton.className = 'kds-web-register';
      registerButton.textContent = 'Регистрация';
      loginButton.insertAdjacentElement('afterend', registerButton);
    }
    if (!loginButton.dataset.kdsAuthBound) {
      loginButton.dataset.kdsAuthBound = '1';
      loginButton.addEventListener('click', () => {
        setMode('login');
        showGate('Войди в свой аккаунт KADZI STORE.');
      });
    }
    if (!registerButton.dataset.kdsAuthBound) {
      registerButton.dataset.kdsAuthBound = '1';
      registerButton.addEventListener('click', () => {
        setMode('register');
        showGate('Создай аккаунт KADZI STORE.');
      });
    }
    const signedIn = window.__kdsWebAuthenticated === true && window.__kdsWebLegalAccepted === true;
    actions.classList.toggle('kds-guest-actions', !signedIn);
    for (const button of [loginButton, registerButton]) {
      button.hidden = signedIn;
      button.style.display = signedIn ? 'none' : '';
    }
  }
  const showApp = () => {
    if (gate) { gate.hidden = true; gate.style.display = 'none'; }
    document.body.classList.remove('kds-auth-dialog-open');
    const legalOverlay = getLegalOverlay();
    if (legalOverlay) { legalOverlay.hidden = true; legalOverlay.style.display = 'none'; }
    if (app) app.style.display = 'block';
    const nav = document.querySelector('.nav');
    if (nav) nav.style.display = '';
    document.documentElement.classList.remove('kds-web-pending');
    hideBoot();
    addGuestLoginButton();
  };
  window.kdsStartWebLogin = (message) => {
    if (session?.access_token && profile && !profile.platform_username) {
      if (form) form.hidden = true;
      if (googleButton) googleButton.hidden = true;
      if (switchButton) switchButton.hidden = true;
      if (usernameStep) usernameStep.hidden = false;
      showGate('Для продолжения выбери уникальный никнейм KADZI.');
      return false;
    }
    if (session?.access_token && profile && profile.platform_username && profile.legal_accepted !== true) {
      showApp();
      const legalOverlay = getLegalOverlay();
      if (legalOverlay) { legalOverlay.hidden = false; legalOverlay.style.display = 'grid'; }
      addLegalExitButton();
      return false;
    }
    setMode('login');
    showGate(message || 'Войди или создай аккаунт KADZI STORE.');
    return false;
  };
  window.kdsStartWebRegister = () => {
    setMode('register');
    showGate('Создай аккаунт KADZI STORE.');
    return false;
  };

  const setMode = next => {
    mode = next === 'register' ? 'register' : 'login';
    if (title) title.textContent = mode === 'register' ? 'Создание аккаунта' : 'Вход в аккаунт';
    if (submit) submit.textContent = mode === 'register' ? 'Зарегистрироваться' : 'Войти';
    if (usernameWrap) usernameWrap.hidden = mode !== 'register';
    if (legalWrap) legalWrap.hidden = mode !== 'register';
    const pass = document.getElementById('kdsAuthPassword');
    if (pass) pass.autocomplete = mode === 'register' ? 'new-password' : 'current-password';
    if (switchButton) switchButton.textContent = mode === 'register' ? 'Уже есть аккаунт? Войти' : 'Нет аккаунта? Зарегистрироваться';
    if (googleButton) googleButton.hidden = false;
    if (usernameStep) usernameStep.hidden = true;
    showStatus('');
  };

  if (!window.supabase?.createClient) {
    showApp();
    const button = document.getElementById('kdsWebLoginButton');
    if (button) button.addEventListener('click', () => showStatus('Модуль входа временно недоступен. Обнови страницу.', true));
    window.__kdsWebReady = Promise.resolve(null);
    return;
  }
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }
  });
  window.kdsSupabase = client;

  async function fetchProfile() {
    const { data, error } = await client.rpc('kds_auth_get_profile');
    if (error) throw new Error(error.message || 'Не удалось загрузить профиль KADZI.');
    return data;
  }
  async function saveLegalAcceptance() {
    if (!session?.access_token) throw new Error('Сессия не найдена. Войди снова.');
    const response = await nativeFetch(`${KDS_WEB_URL}/auth/accept-legal-auth`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${session.access_token}`
      },
      body: JSON.stringify({ accepted: true, privacy_policy_version: PRIVACY_VERSION, user_agreement_version: AGREEMENT_VERSION })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.success !== true) throw new Error(data.error || 'Не удалось сохранить согласие.');
    return data;
  }
  async function completeAuthenticatedState(currentSession) {
    session = currentSession;
    if (!session?.access_token) { showGate(); return null; }
    window.__kdsAuthSession = session;
    let result;
    try { result = await fetchProfile(); }
    catch (error) {
      const message = error?.message || 'Не удалось загрузить профиль KADZI.';
      showGate(message.includes('KDS_PROFILE_NOT_FOUND')
        ? 'Вход через Google выполнен. Профиль KADZI не найден, попытка автоматического восстановления не удалась. Обнови страницу и попробуй снова.'
        : message);
      showStatus(message, true);
      return null;
    }
    profile = result;
    window.__kdsAuthProfile = profile;
    try { if (localStorage.getItem('kds_signup_legal_pending') === '1') { await saveLegalAcceptance(); localStorage.removeItem('kds_signup_legal_pending'); profile = await fetchProfile(); window.__kdsAuthProfile = profile; } } catch (acceptError) { showStatus(acceptError.message || 'Не удалось сохранить подтверждение документов.', true); }
    webAppShim.initDataUnsafe.user = {
      id: Number(profile.telegram_user_id) || 0,
      first_name: profile.platform_username || 'KADZI User',
      username: profile.platform_username || undefined
    };
    if (!profile.platform_username) {
      showGate('Для завершения регистрации придумай уникальный никнейм KADZI.');
      if (form) form.hidden = true;
      if (googleButton) googleButton.hidden = true;
      if (switchButton) switchButton.hidden = true;
      if (usernameStep) usernameStep.hidden = false;
      return null;
    }
    if (form) form.hidden = false;
    if (googleButton) googleButton.hidden = false;
    if (switchButton) switchButton.hidden = false;
    if (profile.legal_accepted !== true) {
      window.__kdsWebAuthenticated = false;
      window.__kdsWebLegalAccepted = false;
      showApp();
      const legalOverlay = getLegalOverlay();
      if (legalOverlay) { legalOverlay.hidden = true; legalOverlay.style.display = 'none'; }
      addLegalExitButton();
      hideBoot();
      document.documentElement.classList.remove('kds-web-pending');
      return null;
    }
    window.__kdsWebAuthenticated = true;
    window.__kdsWebLegalAccepted = true;
    showApp();
    addLogoutButton();
    return profile;
  }
  function addLegalExitButton() {
    const overlay = getLegalOverlay();
    const panel = overlay?.firstElementChild;
    if (!panel || document.getElementById('kdsWebLegalExitButton')) return;
    const button = document.createElement('button');
    button.id = 'kdsWebLegalExitButton';
    button.type = 'button';
    button.className = 'btn ghost';
    button.textContent = 'Продолжить просмотр магазина';
    button.style.cssText = 'width:100%;margin-top:8px;min-height:42px';
    button.addEventListener('click', () => {
      if (overlay) { overlay.hidden = true; overlay.style.display = 'none'; }
      if (app) app.style.display = 'block';
      const nav = document.querySelector('.nav');
      if (nav) nav.style.display = '';
      addGuestLoginButton();
    });
    panel.appendChild(button);
  }

  function addLogoutButton() {
    const profilePage = document.getElementById('profile');
    if (!profilePage || document.getElementById('kdsWebLogoutButton')) return;
    const button = document.createElement('button');
    button.id = 'kdsWebLogoutButton';
    button.type = 'button';
    button.className = 'btn ghost';
    button.textContent = 'Выйти из аккаунта';
    button.style.margin = '14px 0 4px';
    button.addEventListener('click', async () => {
      button.disabled = true;
      try { await client.auth.signOut(); }
      finally { session = null; profile = null; window.__kdsWebAuthenticated = false; window.__kdsWebLegalAccepted = false; location.reload(); }
    });
    profilePage.appendChild(button);
  }

  // Guests may read only explicitly public endpoints. All private reads and every write
  // remain blocked until a Supabase session AND legal acceptance are confirmed.
  window.fetch = async (input, init = {}) => {
    const rawUrl = typeof input === 'string' ? input : (input?.url || '');
    const isKdsFunction = /vpuaihznkswrpsqxgcvm\.supabase\.co\/functions\/v1\//i.test(rawUrl);
    if (!isKdsFunction) return nativeFetch(input, init);

    await window.__kdsAuthReady;
    const requestMethod = String(init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const parsedUrl = new URL(rawUrl, location.href);
    const functionName = (parsedUrl.pathname.match(/\/functions\/v1\/([^/]+)/i) || [])[1] || '';
    const section = parsedUrl.searchParams.get('section') || '';
    const isPublicStats = functionName === 'kds-public-stats';
    const isPublicStoreBootstrap = functionName === 'kds-api-v9' && !section;
    const isPublicMarketplaceRead = functionName === 'kds-marketplace' &&
      ['bootstrap', 'listings', 'listing_detail', 'public_profile'].includes(section);
    const isPublicRead = requestMethod === 'GET' &&
      (isPublicStats || isPublicStoreBootstrap || isPublicMarketplaceRead);

    const authenticated = window.__kdsWebAuthenticated === true &&
      window.__kdsWebLegalAccepted === true && !!session?.access_token;
    if (!authenticated && !isPublicRead) {
      return new Response(JSON.stringify({ error: session?.access_token ? 'LEGAL_ACCEPTANCE_REQUIRED' : 'AUTH_REQUIRED' }), {
        status: session?.access_token ? 428 : 401,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
      });
    }

    const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
    headers.delete('X-Telegram-Init-Data');
    if (authenticated) headers.set('Authorization', `Bearer ${session.access_token}`);
    else headers.delete('Authorization');
    return nativeFetch(input, { ...init, headers });
  };

  if (switchButton) switchButton.addEventListener('click', () => setMode(mode === 'login' ? 'register' : 'login'));
  if (form) form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit) submit.disabled = true;
    const email = document.getElementById('kdsAuthEmail')?.value.trim() || '';
    const password = document.getElementById('kdsAuthPassword')?.value || '';
    const username = document.getElementById('kdsAuthUsername')?.value.trim() || '';
    try {
      if (mode === 'register') {
        if (!/^[A-Za-z0-9]{3,20}$/.test(username)) throw new Error('Никнейм: 3–20 символов, только латинские буквы и цифры.');
        if (!document.getElementById('kdsAuthLegal')?.checked) throw new Error('Прими политику конфиденциальности и пользовательское соглашение.');
        if (password.length < 8) throw new Error('Пароль должен содержать минимум 8 символов.');
        showStatus('Создаём аккаунт…');
        try { localStorage.setItem('kds_signup_legal_pending', '1'); } catch (_) {}
        const { data, error } = await client.auth.signUp({
          email, password,
          options: {
            emailRedirectTo: `${location.origin}/`,
            data: {
              platform_username: username
            }
          }
        });
        if (error) { try { localStorage.removeItem('kds_signup_legal_pending'); } catch (_) {} throw error; }
        if (data.session) {
          session = data.session;
          const readyProfile = await completeAuthenticatedState(session);
          if (readyProfile) location.reload();
        } else {
          setMode('login');
          showStatus('Аккаунт создан. Проверь почту и подтверди адрес, затем войди с этим email и паролем.');
        }
      } else {
        showStatus('Выполняем вход…');
        const { data, error } = await client.auth.signInWithPassword({ email, password });
        if (error) throw error;
        const readyProfile = await completeAuthenticatedState(data.session);
        if (readyProfile) location.reload();
      }
    } catch (error) { showStatus(error.message || 'Ошибка авторизации.', true); }
    finally { if (submit) submit.disabled = false; }
  });
  if (googleButton) googleButton.addEventListener('click', async () => {
    googleButton.disabled = true;
    showStatus('Открываем защищённый вход KADZI STORE через Google…');
    try {
      const { error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${location.origin}/`, queryParams: { prompt: 'select_account' } }
      });
      if (error) throw error;
    } catch (error) {
      showStatus(error.message || 'Не удалось войти через Google. Проверь настройки Google Provider в Supabase.', true);
      googleButton.disabled = false;
    }
  });
  const usernameForm = document.getElementById('kdsUsernameForm');
  if (usernameForm) usernameForm.addEventListener('submit', async event => {
    event.preventDefault();
    const username = document.getElementById('kdsUsernameValue')?.value.trim() || '';
    if (!/^[A-Za-z0-9]{3,20}$/.test(username)) { showStatus('Никнейм: 3–20 символов, только латинские буквы и цифры.', true); return; }
    const button = usernameForm.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    try {
      const { data, error } = await client.rpc('kds_auth_set_platform_username', { p_username: username });
      if (error) throw error;
      profile = await fetchProfile();
      window.__kdsAuthProfile = profile;
      if (!profile.platform_username) throw new Error('Никнейм не сохранился.');
      if (usernameStep) usernameStep.hidden = true;
      if (form) form.hidden = false;
      if (googleButton) googleButton.hidden = false;
      if (switchButton) switchButton.hidden = false;
      if (profile.legal_accepted !== true) {
        window.__kdsWebAuthenticated = false;
        window.__kdsWebLegalAccepted = false;
        showApp();
        const legalOverlay = getLegalOverlay(); if (legalOverlay) { legalOverlay.hidden = true; legalOverlay.style.display = 'none'; }
        addLegalExitButton();
      } else {
        window.__kdsWebAuthenticated = true; window.__kdsWebLegalAccepted = true; showApp(); addLogoutButton(); location.reload();
      }
    } catch (error) { showStatus(error.message || 'Не удалось сохранить никнейм.', true); }
    finally { if (button) button.disabled = false; }
  });

  document.addEventListener('click', async event => {
    const acceptLegal = event.target?.closest?.('#kdsWebAcceptLegal');
    if (!acceptLegal) return;
    if (!document.getElementById('kdsWebLegalCheckbox')?.checked) {
      const message = document.getElementById('kdsWebLegalMessage');
      if (message) message.textContent = 'Поставь отметку, чтобы продолжить.';
      return;
    }
    acceptLegal.disabled = true;
    const message = document.getElementById('kdsWebLegalMessage');
    if (message) message.textContent = 'Сохраняем согласие…';
    try {
      await saveLegalAcceptance();
      profile = await fetchProfile();
      window.__kdsAuthProfile = profile;
      if (profile.legal_accepted !== true) throw new Error('Сервер не подтвердил согласие.');
      window.__kdsWebAuthenticated = true;
      window.__kdsWebLegalAccepted = true;
      showApp(); addLogoutButton(); location.reload();
    } catch (error) {
      if (message) message.textContent = error.message || 'Не удалось сохранить согласие.';
      acceptLegal.disabled = false;
    }
  });

  // Header login button, if present in an older site source, opens the same website auth gate.
  const headerLogin = document.getElementById('kdsWebLoginButton');
  if (headerLogin && !headerLogin.dataset.kdsAuthBound) { headerLogin.dataset.kdsAuthBound = '1'; headerLogin.addEventListener('click', () => { setMode('login'); showGate('Войди в свой аккаунт KADZI STORE.'); }); }
  const headerRegister = document.getElementById('kdsWebRegisterButton');
  if (headerRegister && !headerRegister.dataset.kdsAuthBound) { headerRegister.dataset.kdsAuthBound = '1'; headerRegister.addEventListener('click', () => { setMode('register'); showGate('Создай аккаунт KADZI STORE.'); }); }

  setMode('login');
  window.__kdsAuthReady = (async () => {
    try {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      session = data.session;
      if (!session) { showApp(); addGuestLoginButton(); return null; }
      const result = await completeAuthenticatedState(session);
      return result;
    } catch (error) {
      showGate('Не удалось проверить сессию. Попробуй войти ещё раз.');
      showStatus(error.message || 'Ошибка проверки сессии.', true);
      return null;
    } finally { /* auth state promise resolves after session restoration and profile check */ }
  })();
  window.__kdsWebReady = window.__kdsAuthReady;
  client.auth.onAuthStateChange((event, nextSession) => {
    if (event === 'SIGNED_OUT') {
      session = null; profile = null;
      window.__kdsAuthSession = null; window.__kdsAuthProfile = null;
      window.__kdsWebAuthenticated = false; window.__kdsWebLegalAccepted = false;
      showApp(); addGuestLoginButton();
      return;
    }
    if (nextSession?.access_token) {
      session = nextSession;
      window.__kdsAuthSession = nextSession;
    }
  });
})();
