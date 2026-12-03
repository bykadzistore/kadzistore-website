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
  const resetButton = document.getElementById('kdsAuthReset');
  let switchButton = document.getElementById('kdsAuthSwitch');
  const title = document.getElementById('kdsAuthTitle');
  const gateMessage = document.getElementById('kdsWebGateMessage');
  const usernameStep = document.getElementById('kdsUsernameStep');
  const accountPasswordCard = document.getElementById('kdsAccountPasswordCard');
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
  let recoveryMode = false;
  let session = null;
  let profile = null;
  window.__kdsAuthReady = Promise.resolve(null);
  window.__kdsWebMode = true;
  window.__kdsWebAuthenticated = false;
  window.__kdsWebLegalAccepted = false;
  window.__kdsWebIsAdmin = false;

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
    recoveryMode = false;
    mode = next === 'register' ? 'register' : 'login';
    if (title) title.textContent = mode === 'register' ? 'Создание аккаунта' : 'Вход в аккаунт';
    if (submit) submit.textContent = mode === 'register' ? 'Зарегистрироваться' : 'Войти';
    if (usernameWrap) usernameWrap.hidden = mode !== 'register';
    if (legalWrap) legalWrap.hidden = mode !== 'register';
    const pass = document.getElementById('kdsAuthPassword');
    const passConfirm = document.getElementById('kdsAuthPasswordConfirm');
    if (pass) { pass.autocomplete = mode === 'register' ? 'new-password' : 'current-password'; pass.placeholder = 'Не менее 8 символов'; }
    if (passConfirm) { passConfirm.hidden = true; passConfirm.required = false; passConfirm.value = ''; }
    if (switchButton) { switchButton.hidden = false; switchButton.textContent = mode === 'register' ? 'Уже есть аккаунт? Войти' : 'Нет аккаунта? Зарегистрироваться'; }
    if (googleButton) googleButton.hidden = false;
    if (resetButton) resetButton.hidden = mode !== 'login';
    if (usernameStep) usernameStep.hidden = true;
    showStatus('');
  };
  function showPasswordRecovery() {
    recoveryMode = true;
    mode = 'recovery';
    if (title) title.textContent = 'Новый пароль';
    if (gateMessage) gateMessage.textContent = 'Задай новый пароль для своего аккаунта KADZI STORE.';
    if (submit) submit.textContent = 'Сохранить пароль';
    if (usernameWrap) usernameWrap.hidden = true;
    if (legalWrap) legalWrap.hidden = true;
    const pass = document.getElementById('kdsAuthPassword');
    const passConfirm = document.getElementById('kdsAuthPasswordConfirm');
    if (pass) { pass.value = ''; pass.autocomplete = 'new-password'; pass.placeholder = 'Новый пароль · минимум 8 символов'; }
    if (passConfirm) { passConfirm.hidden = false; passConfirm.required = true; passConfirm.value = ''; passConfirm.placeholder = 'Повтори новый пароль'; }
    if (switchButton) switchButton.hidden = true;
    if (googleButton) googleButton.hidden = true;
    if (resetButton) resetButton.hidden = true;
    if (usernameStep) usernameStep.hidden = true;
    if (form) form.hidden = false;
    showGate('Задай новый пароль для своего аккаунта KADZI STORE.');
    pass?.focus();
  }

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
  async function refreshWebAdminStatus() {
    window.__kdsWebIsAdmin = false;
    if (!session?.access_token || window.__kdsWebLegalAccepted !== true) return false;
    try {
      const response = await nativeFetch('/api/web/auth/me', {
        method: 'GET', cache: 'no-store',
        headers: { 'Authorization': `Bearer ${session.access_token}`, 'apikey': SUPABASE_KEY }
      });
      if (!response.ok) return false;
      const data = await response.json().catch(() => ({}));
      window.__kdsWebIsAdmin = data.is_admin === true;
      return window.__kdsWebIsAdmin;
    } catch (_) { window.__kdsWebIsAdmin = false; return false; }
  }
  function maskKdsEmail(email) {
    const parts = String(email || '').split('@');
    if (parts.length !== 2 || !parts[0] || !parts[1]) return 'Почта аккаунта';
    const name = parts[0];
    return (name.length <= 2 ? name[0] + '*' : name.slice(0, 2) + '***') + '@' + parts[1];
  }
  function refreshPasswordMethods() {
    const email = String(session?.user?.email || '').trim();
    const emailConfirmed = Boolean(session?.user?.email_confirmed_at || session?.user?.confirmed_at);
    const telegramId = Number(profile?.telegram_user_id || 0);
    const emailMethod = document.getElementById('kdsPasswordEmailMethod');
    const telegramMethod = document.getElementById('kdsPasswordTelegramMethod');
    const emailLabel = document.getElementById('kdsPasswordEmailAddress');
    const telegramLabel = document.getElementById('kdsPasswordTelegramAddress');
    const sendButton = document.getElementById('kdsPasswordSendCode');
    if (emailLabel) emailLabel.textContent = email ? (emailConfirmed ? maskKdsEmail(email) : 'Почта не подтверждена') : 'Почта не указана';
    if (telegramLabel) telegramLabel.textContent = telegramId > 0 ? 'Аккаунт привязан' : 'Сначала привяжи Telegram';
    if (emailMethod) emailMethod.hidden = !email || !emailConfirmed;
    if (telegramMethod) telegramMethod.hidden = !(telegramId > 0);
    const radios = [...document.querySelectorAll('input[name="kdsPasswordChannel"]')];
    const available = radios.filter(x => !x.closest('label')?.hidden);
    if (sendButton) {
      sendButton.hidden = available.length === 0;
      sendButton.disabled = available.length === 0;
    }
    if (available.length === 0) {
      const status = document.getElementById('kdsAccountPasswordStatus');
      if (status) status.textContent = 'Подтверди почту аккаунта или привяжи Telegram, чтобы сменить пароль.';
    }
    const selected = radios.find(x => x.checked && !x.disabled && !x.closest('label')?.hidden);
    if (!selected) {
      const preferred = radios.find(x => x.value === (email ? 'email' : 'telegram') && !x.closest('label')?.hidden);
      if (preferred) preferred.checked = true;
      else if (radios.find(x => !x.closest('label')?.hidden)) radios.find(x => !x.closest('label')?.hidden).checked = true;
    }
  }
  async function passwordNotificationsRequest(payload) {
    if (!session?.access_token || !window.__kdsWebAuthenticated || !window.__kdsWebLegalAccepted) {
      throw new Error('Сначала войди в аккаунт KADZI STORE.');
    }
    const response = await nativeFetch(`${SUPABASE_URL}/functions/v1/kds-notifications`, {
      method: 'POST', cache: 'no-store',
      headers: {
        'Content-Type': 'application/json', 'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${session.access_token}`
      },
      body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const messages = {
        PASSWORD_CODE_RATE_LIMITED: 'Повторный код можно запросить через минуту.',
        TELEGRAM_NOT_LINKED: 'Сначала привяжи Telegram в настройках уведомлений.',
        ACCOUNT_EMAIL_NOT_VERIFIED: 'Почта аккаунта не подтверждена. Выбери Telegram или подтверди почту.',
        PASSWORD_CODE_INVALID: 'Неверный код. Проверь сообщение и попробуй ещё раз.',
        PASSWORD_CODE_EXPIRED: 'Код истёк. Запроси новый.',
        PASSWORD_CODE_ATTEMPTS_EXCEEDED: 'Слишком много попыток. Запроси новый код.',
        PASSWORD_CODE_REQUIRED: 'Сначала подтверди шестизначный код.',
        PASSWORD_CODE_DELIVERY_FAILED: 'Не удалось отправить код. Попробуй другой способ или обратись в поддержку.',
        PASSWORD_UPDATE_FAILED: 'Не удалось сохранить пароль. Запроси новый код и повтори попытку.',
        EMAIL_DELIVERY_NOT_CONFIGURED: 'Отправка кода на почту временно не настроена. Используй Telegram.'
      };
      const failure = new Error(messages[data.error] || data.error || 'Не удалось выполнить операцию.');
      failure.code = data.error || 'NOTIFICATION_REQUEST_FAILED';
      throw failure;
    }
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
    if (!session?.access_token) { if (accountPasswordCard) accountPasswordCard.hidden = true; showGate(); return null; }
    window.__kdsAuthSession = session;
    if (recoveryMode) { showPasswordRecovery(); return null; }
    if (accountPasswordCard) accountPasswordCard.hidden = true;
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
    await refreshWebAdminStatus();
    if (accountPasswordCard) accountPasswordCard.hidden = false;
    refreshPasswordMethods();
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
      if (recoveryMode) {
        const confirmation = document.getElementById('kdsAuthPasswordConfirm')?.value || '';
        if (password.length < 8) throw new Error('Новый пароль должен содержать минимум 8 символов.');
        if (password !== confirmation) throw new Error('Пароли не совпадают.');
        if (!session?.access_token) throw new Error('Ссылка восстановления устарела. Запроси новую ссылку.');
        showStatus('Сохраняем новый пароль…');
        const { data, error } = await client.auth.updateUser({ password });
        if (error) throw error;
        recoveryMode = false;
        session = data?.session || session;
        showStatus('Пароль обновлён. Выполняем вход…');
        const readyProfile = await completeAuthenticatedState(session);
        if (readyProfile) location.replace(location.origin + '/');
      } else if (mode === 'register') {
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
          showStatus('Если адрес новый, подтверди регистрацию по ссылке в письме. Если он уже используется для Google-входа, письмо не придёт: войди через Google и установи пароль в Профиле.');
        }
      } else {
        showStatus('Выполняем вход…');
        const { data, error } = await client.auth.signInWithPassword({ email, password });
        if (error) {
          const message = String(error.message || '');
          if (/invalid login credentials/i.test(message)) {
            throw new Error('Не удалось войти. Проверь email и пароль. Если этот email уже используется в аккаунте Google, войди через Google и задай пароль в Профиле → «Пароль для входа по почте».');
          }
          throw error;
        }
        const readyProfile = await completeAuthenticatedState(data.session);
        if (readyProfile) location.reload();
      }
    } catch (error) { showStatus(error.message || 'Ошибка авторизации.', true); }
    finally { if (submit) submit.disabled = false; }
  });
  const accountPasswordForm = document.getElementById('kdsAccountPasswordForm');
  const passwordSendButton = document.getElementById('kdsPasswordSendCode');
  const passwordCodeStep = document.getElementById('kdsPasswordCodeStep');
  const passwordVerifyButton = document.getElementById('kdsPasswordVerifyCode');
  const passwordCodeInput = document.getElementById('kdsPasswordCode');
  const passwordStatus = document.getElementById('kdsAccountPasswordStatus');
  let passwordChangeChallengeId = null;
  let passwordCodeVerified = false;
  if (passwordSendButton) passwordSendButton.addEventListener('click', async () => {
    const selectedChannel = document.querySelector('input[name="kdsPasswordChannel"]:checked')?.value || '';
    if (!selectedChannel) { if (passwordStatus) passwordStatus.textContent = 'Для аккаунта не найден доступный способ подтверждения.'; return; }
    passwordSendButton.disabled = true;
    if (passwordStatus) passwordStatus.textContent = 'Отправляем одноразовый код…';
    try {
      const result = await passwordNotificationsRequest({ action: 'start_password_change_code', channel: selectedChannel });
      passwordChangeChallengeId = result.challenge_id;
      passwordCodeVerified = false;
      if (accountPasswordForm) accountPasswordForm.hidden = true;
      if (passwordCodeStep) passwordCodeStep.hidden = false;
      if (passwordCodeInput) { passwordCodeInput.value = ''; passwordCodeInput.focus(); }
      document.querySelectorAll('input[name="kdsPasswordChannel"]').forEach(input => input.disabled = true);
      passwordSendButton.textContent = 'Код отправлен';
      if (passwordStatus) passwordStatus.textContent = result.channel === 'email'
        ? `Код отправлен на ${result.destination}. Он действует 5 минут.`
        : 'Код отправлен в привязанный Telegram. Он действует 5 минут.';
      window.setTimeout(() => { passwordSendButton.disabled = false; passwordSendButton.textContent = 'Получить новый код'; }, 60_000);
    } catch (error) {
      if (passwordStatus) passwordStatus.textContent = error.message || 'Не удалось отправить код.';
      passwordSendButton.disabled = false;
    }
  });
  if (passwordVerifyButton) passwordVerifyButton.addEventListener('click', async () => {
    const code = String(passwordCodeInput?.value || '').trim();
    if (!passwordChangeChallengeId) { if (passwordStatus) passwordStatus.textContent = 'Сначала запроси код.'; return; }
    if (!/^\d{6}$/.test(code)) { if (passwordStatus) passwordStatus.textContent = 'Введи шестизначный код.'; return; }
    passwordVerifyButton.disabled = true;
    if (passwordStatus) passwordStatus.textContent = 'Проверяем код…';
    try {
      await passwordNotificationsRequest({ action: 'verify_password_change_code', challenge_id: passwordChangeChallengeId, code });
      passwordCodeVerified = true;
      if (accountPasswordForm) accountPasswordForm.hidden = false;
      if (passwordCodeStep) passwordCodeStep.hidden = true;
      if (passwordSendButton) passwordSendButton.hidden = true;
      document.querySelectorAll('input[name="kdsPasswordChannel"]').forEach(input => input.disabled = true);
      document.getElementById('kdsAccountNewPassword')?.focus();
      if (passwordStatus) passwordStatus.textContent = 'Код подтверждён. Теперь задай новый пароль.';
    } catch (error) {
      if (passwordStatus) passwordStatus.textContent = error.message || 'Код не подтверждён.';
      passwordVerifyButton.disabled = false;
    }
  });
  if (accountPasswordForm) accountPasswordForm.addEventListener('submit', async event => {
    event.preventDefault();
    const password = document.getElementById('kdsAccountNewPassword')?.value || '';
    const confirmPassword = document.getElementById('kdsAccountNewPasswordConfirm')?.value || '';
    const button = document.getElementById('kdsAccountPasswordSubmit');
    if (!passwordChangeChallengeId || !passwordCodeVerified) { if (passwordStatus) passwordStatus.textContent = 'Сначала подтверди шестизначный код на почте или в Telegram.'; return; }
    if (password.length < 8) { if (passwordStatus) passwordStatus.textContent = 'Пароль должен содержать минимум 8 символов.'; return; }
    if (password !== confirmPassword) { if (passwordStatus) passwordStatus.textContent = 'Пароли не совпадают.'; return; }
    if (button) button.disabled = true;
    if (passwordStatus) passwordStatus.textContent = 'Сохраняем новый пароль…';
    try {
      await passwordNotificationsRequest({ action: 'complete_password_change', challenge_id: passwordChangeChallengeId, password });
      accountPasswordForm.reset();
      accountPasswordForm.hidden = true;
      if (passwordCodeStep) passwordCodeStep.hidden = true;
      if (passwordSendButton) { passwordSendButton.hidden = false; passwordSendButton.disabled = false; passwordSendButton.textContent = 'Получить код'; }
      document.querySelectorAll('input[name="kdsPasswordChannel"]').forEach(input => { input.disabled = false; });
      passwordChangeChallengeId = null;
      passwordCodeVerified = false;
      refreshPasswordMethods();
      if (passwordStatus) passwordStatus.textContent = 'Пароль успешно изменён. Для следующей смены потребуется новый код.';
    } catch (error) {
      if (passwordStatus) passwordStatus.textContent = error.message || 'Не удалось изменить пароль.';
      if (['PASSWORD_UPDATE_FAILED', 'PASSWORD_CODE_REQUIRED', 'PASSWORD_CODE_EXPIRED'].includes(error.code || error.message)) {
        passwordChangeChallengeId = null;
        passwordCodeVerified = false;
        if (accountPasswordForm) accountPasswordForm.hidden = true;
        if (passwordCodeStep) passwordCodeStep.hidden = true;
        if (passwordSendButton) { passwordSendButton.hidden = false; passwordSendButton.disabled = false; passwordSendButton.textContent = 'Получить новый код'; }
        document.querySelectorAll('input[name="kdsPasswordChannel"]').forEach(input => { input.disabled = false; });
      }
    } finally { if (button) button.disabled = false; }
  });

  if (resetButton) resetButton.addEventListener('click', async () => {
    const email = document.getElementById('kdsAuthEmail')?.value.trim() || '';
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showStatus('Сначала укажи электронную почту аккаунта.', true);
      document.getElementById('kdsAuthEmail')?.focus();
      return;
    }
    resetButton.disabled = true;
    try {
      showStatus('Отправляем ссылку для установки нового пароля…');
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/` });
      if (error) throw error;
      showStatus('Письмо отправлено. Открой ссылку из письма, задай новый пароль и вернись на сайт. Проверь также папку «Спам».');
    } catch (error) {
      showStatus(error.message || 'Не удалось отправить ссылку восстановления.', true);
    } finally { resetButton.disabled = false; }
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
      await refreshWebAdminStatus();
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
  window.__kdsAuthReady.then(() => {
    const params = new URLSearchParams(location.search);
    const requestedNext = params.get('next') || '';
    const safeNext = requestedNext.startsWith('/') && !requestedNext.startsWith('//') ? requestedNext : '';
    if (session?.access_token && window.__kdsWebAuthenticated && safeNext) {
      location.replace(safeNext);
      return;
    }
    if (!session?.access_token && params.get('kdsAuth') === 'login') {
      setMode('login');
      showGate('Войди в аккаунт KADZI STORE через Google или email.');
    }
  });
  client.auth.onAuthStateChange((event, nextSession) => {
    if (event === 'PASSWORD_RECOVERY') {
      session = nextSession || session;
      window.__kdsAuthSession = session;
      showPasswordRecovery();
      return;
    }
    if (event === 'SIGNED_OUT') {
      session = null; profile = null;
      window.__kdsAuthSession = null; window.__kdsAuthProfile = null;
      window.__kdsWebAuthenticated = false; window.__kdsWebLegalAccepted = false; window.__kdsWebIsAdmin = false;
      if (accountPasswordCard) accountPasswordCard.hidden = true;
      showApp(); addGuestLoginButton();
      return;
    }
    if (nextSession?.access_token) {
      session = nextSession;
      window.__kdsAuthSession = nextSession;
    }
  });
})();
