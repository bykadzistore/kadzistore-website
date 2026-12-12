(() => {
  'use strict';
  const SUPABASE_URL = `${location.origin}/api/supabase`;
  const SUPABASE_KEY = 'sb_publishable_CoMVy5ujMwXQIIGoq0jYUw_xnzweWvi';
  const PRIVACY_VERSION = '2026-12-02-2';
  const AGREEMENT_VERSION = '2026-12-02-1';
  const KDS_WEB_URL = `${SUPABASE_URL}/functions/v1/kds-web`;
  const KDS_MEDIA_REFERRAL_KEY = 'kds_pending_media_referral';
  const KDS_MEDIA_REFERRAL_COOKIE = 'kds_media_first_touch';
  const KDS_MEDIA_REFERRAL_TTL = 30 * 24 * 60 * 60 * 1000;
  const KDS_MEDIA_VISITOR_KEY = 'kds_media_visitor_id';
  function readCookie(name) {
    const prefix = encodeURIComponent(name) + '=';
    const item = document.cookie.split(';').map(x => x.trim()).find(x => x.startsWith(prefix));
    return item ? decodeURIComponent(item.slice(prefix.length)) : '';
  }
  function writeFirstTouch(code) {
    let value = String(code || '').trim();
    if (!/^[A-Za-z0-9_-]{12,64}$/.test(value)) return '';
    const existing = readCookie(KDS_MEDIA_REFERRAL_COOKIE);
    if (existing && /^[A-Za-z0-9_-]{12,64}$/.test(existing)) return existing;
    let expiresAt = Date.now() + KDS_MEDIA_REFERRAL_TTL;
    // Preserve the saved first touch and its original expiry if cookies were cleared or blocked.
    let hasSavedFirstTouch = false;
    try {
      const saved = JSON.parse(localStorage.getItem(KDS_MEDIA_REFERRAL_KEY) || 'null');
      if (saved && saved.expires_at > Date.now() && /^[A-Za-z0-9_-]{12,64}$/.test(saved.code || '')) {
        value = saved.code;
        expiresAt = Number(saved.expires_at);
        hasSavedFirstTouch = true;
      }
    } catch (_) {}
    // Migrate a referral captured by the previous sessionStorage implementation before considering a newer URL.
    if (!hasSavedFirstTouch) {
      try {
        const legacy = sessionStorage.getItem(KDS_MEDIA_REFERRAL_KEY) || '';
        if (/^[A-Za-z0-9_-]{12,64}$/.test(legacy)) value = legacy;
      } catch (_) {}
    }
    const maxAge = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
    document.cookie = `${encodeURIComponent(KDS_MEDIA_REFERRAL_COOKIE)}=${encodeURIComponent(value)}; expires=${new Date(expiresAt).toUTCString()}; Max-Age=${maxAge}; Path=/; SameSite=Lax; Secure`;
    try { localStorage.setItem(KDS_MEDIA_REFERRAL_KEY, JSON.stringify({ code: value, expires_at: expiresAt })); } catch (_) {}
    return value;
  }
  function readFirstTouch() {
    const cookie = readCookie(KDS_MEDIA_REFERRAL_COOKIE);
    if (/^[A-Za-z0-9_-]{12,64}$/.test(cookie)) return cookie;
    try {
      const legacy = sessionStorage.getItem(KDS_MEDIA_REFERRAL_KEY) || '';
      if (/^[A-Za-z0-9_-]{12,64}$/.test(legacy)) return writeFirstTouch(legacy);
      const saved = JSON.parse(localStorage.getItem(KDS_MEDIA_REFERRAL_KEY) || 'null');
      if (saved && saved.expires_at > Date.now() && /^[A-Za-z0-9_-]{12,64}$/.test(saved.code || '')) return writeFirstTouch(saved.code);
      localStorage.removeItem(KDS_MEDIA_REFERRAL_KEY);
    } catch (_) {}
    return '';
  }
  function getMediaVisitorId() {
    try {
      let id = localStorage.getItem(KDS_MEDIA_VISITOR_KEY) || '';
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
        id = crypto.randomUUID();
        localStorage.setItem(KDS_MEDIA_VISITOR_KEY, id);
      }
      return id;
    } catch (_) { return ''; }
  }
  try {
    const params = new URLSearchParams(location.search);
    const incomingReferral = params.get('ref') || '';
    if (/^[A-Za-z0-9_-]{12,64}$/.test(incomingReferral)) {
      // First-touch wins for 30 days: a later partner URL cannot replace it.
      writeFirstTouch(incomingReferral);
      const visitorId = getMediaVisitorId();
      const trackedKey = `kds_media_visit_tracked:${incomingReferral}`;
      const pendingKey = `kds_media_visit_pending:${incomingReferral}`;
      if (visitorId && !sessionStorage.getItem(trackedKey) && !sessionStorage.getItem(pendingKey)) {
        sessionStorage.setItem(pendingKey, '1');
        fetch(`${location.origin}/api/supabase/functions/v1/kds-media-track`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY },
          body: JSON.stringify({ referral_code: incomingReferral, visitor_id: visitorId }),
          cache: 'no-store', credentials: 'omit', keepalive: true
        }).then(async response => {
          const result = await response.json().catch(() => ({}));
          if (response.ok && result.success === true && result.tracked === true) sessionStorage.setItem(trackedKey, '1');
        }).catch(error => {
          console.warn('KADZI media referral visit tracking unavailable:', error?.message || error);
        }).finally(() => sessionStorage.removeItem(pendingKey));
      }
    }
    if (params.has('ref')) { params.delete('ref'); const cleanQuery = params.toString(); history.replaceState(history.state, '', location.pathname + (cleanQuery ? '?' + cleanQuery : '') + location.hash); }
  } catch (_) {}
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
  const emailOtpButton = document.getElementById('kdsAuthEmailOtp');
  const emailOtpStep = document.getElementById('kdsAuthEmailOtpStep');
  const emailOtpCodeInput = document.getElementById('kdsAuthEmailOtpCode');
  const authEmailInput = document.getElementById('kdsAuthEmail');
  const authPasswordInput = document.getElementById('kdsAuthPassword');
  const authPasswordLabel = document.getElementById('kdsAuthPasswordLabel');
  const emailOtpResendButton = document.getElementById('kdsAuthEmailOtpResend');
  const emailOtpBackButton = document.getElementById('kdsAuthEmailOtpBack');
  let switchButton = document.getElementById('kdsAuthSwitch');
  const title = document.getElementById('kdsAuthTitle');
  const gateMessage = document.getElementById('kdsWebGateMessage');
  const usernameStep = document.getElementById('kdsUsernameStep');
  const accountPasswordCard = document.getElementById('kdsAccountPasswordCard');
  const accountEmailCard = document.getElementById('kdsAccountEmailCard');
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
  let pendingSignupEmail = '';
  let activeSignupStage = 1;
  let pendingAccountEmailTarget = '';
  let accountEmailChangeRequested = false;
  let accountEmailChangeCompleted = false;
  try {
    pendingAccountEmailTarget = sessionStorage.getItem('kds_auth_email_change_pending') || '';
    accountEmailChangeRequested = !!pendingAccountEmailTarget;
  } catch (_) {}
  let emailOtpPending = false;
  let emailOtpEmail = '';
  let emailOtpBusy = false;
  let session = null;
  let profile = null;
  let mfaPendingSession = null;
  let mfaLoginBusy = false;
  let mfaEnrollment = null;
  let authRefreshPromise = null;
  let authRetryNoticeShown = false;
  window.__kdsAuthReady = Promise.resolve(null);
  window.__kdsWebMode = true;
  window.__kdsWebAuthenticated = false;
  window.__kdsWebLegalAccepted = false;
  window.__kdsWebIsAdmin = false;
  window.__kdsWebAdminReady = Promise.resolve(false);
  window.__kdsMfaSettingsReady = Promise.resolve();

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
  const authEmailErrorMessage = (error, fallback) => {
    const code = String(error?.code || error?.error_code || '');
    const message = String(error?.message || '');
    const combined = `${code} ${message}`;
    if (/user already registered|email.*already.*registered/i.test(combined)) {
      return 'Аккаунт с этой почтой уже существует. Войди тем способом, которым регистрировался: через Google или по email и паролю.';
    }
    if (/over_email_send_rate_limit|email rate limit exceeded|\b429\b/i.test(combined)) {
      return 'Сейчас не удалось отправить письмо. Подожди немного и попробуй ещё раз.';
    }
    if (/email_address_not_authorized/i.test(combined)) {
      return 'Не удалось отправить письмо на этот адрес. Проверь почту и попробуй позже. Если проблема повторится, обратись в поддержку.';
    }
    if (/signup_disabled/i.test(combined)) {
      return 'Регистрация сейчас временно недоступна. Попробуй позже или обратись в поддержку.';
    }
    if (/smtp|resend|supabase|internal server|fetch failed|network error/i.test(message)) {
      return fallback || 'Не удалось выполнить действие. Попробуй позже или обратись в поддержку.';
    }
    return message || fallback;
  };
  const hideBoot = () => { if (window.__kdsStartupHoldBoot === true) return; if (boot) boot.hidden = true; };
  const showGate = (message = 'Войди или создай аккаунт KADZI STORE.') => {
    // Auth/profile could not be completed: release the startup cover and show
    // the login/recovery gate instead of leaving the visitor on a spinner.
    window.__kdsStartupHoldBoot = false;
    if (!session?.access_token) { window.__kdsWebAuthenticated = false; window.__kdsWebLegalAccepted = false; }
    const legalOverlay = getLegalOverlay();
    if (legalOverlay) { legalOverlay.hidden = true; legalOverlay.style.display = 'none'; }
    if (gate) { gate.hidden = false; gate.style.display = 'flex'; }
    document.body.classList.add('kds-auth-dialog-open');
    document.documentElement.classList.add('kds-auth-dialog-open');
    if (gateMessage) gateMessage.textContent = message;
    document.documentElement.classList.remove('kds-web-pending');
    hideBoot();
  };
  const hideGate = () => {
    window.__kdsStartupHoldBoot = false;
    if (gate) { gate.hidden = true; gate.style.display = 'none'; }
    document.body.classList.remove('kds-auth-dialog-open');
    document.documentElement.classList.remove('kds-auth-dialog-open');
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
    document.documentElement.classList.remove('kds-auth-dialog-open');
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

  const KDS_PASSWORD_SYMBOLS = "!@#$%^&*()_+-=[]{};':\"|<>?,./`~\\";
  function kdsPasswordRuleState(password) {
    const value = String(password || '');
    return {
      length: value.length >= 8,
      lower: /[a-z]/.test(value),
      upper: /[A-Z]/.test(value),
      digit: /[0-9]/.test(value),
      symbol: [...KDS_PASSWORD_SYMBOLS].some(symbol => value.includes(symbol))
    };
  }
  function renderKdsPasswordChecklist(input, checklist, confirmInput, matchNode) {
    if (!input || !checklist) return false;
    const value = String(input.value || '');
    const state = kdsPasswordRuleState(value);
    let valid = true;
    checklist.querySelectorAll('[data-password-rule]').forEach(item => {
      const key = item.dataset.passwordRule;
      const met = state[key] === true;
      item.classList.toggle('is-met', met);
      item.setAttribute('aria-label', `${item.textContent.trim()}: ${met ? 'выполнено' : 'не выполнено'}`);
      valid = valid && met;
    });
    checklist.classList.toggle('is-valid', valid);
    if (matchNode && confirmInput && !confirmInput.hidden) {
      const hasConfirm = String(confirmInput.value || '').length > 0;
      const matches = hasConfirm && confirmInput.value === value;
      matchNode.hidden = !hasConfirm;
      matchNode.classList.toggle('is-match', matches);
      matchNode.textContent = hasConfirm ? (matches ? '✓ Пароли совпадают' : 'Пароли пока не совпадают') : '';
    }
    return valid;
  }
  function validateKdsNewPassword(password, label = 'Пароль') {
    const value = String(password || '');
    const state = kdsPasswordRuleState(value);
    if (!state.length) throw new Error(`${label}: минимум 8 символов.`);
    if (!state.lower) throw new Error(`${label}: добавь хотя бы одну строчную латинскую букву.`);
    if (!state.upper) throw new Error(`${label}: добавь хотя бы одну заглавную латинскую букву.`);
    if (!state.digit) throw new Error(`${label}: добавь хотя бы одну цифру.`);
    if (!state.symbol) throw new Error(`${label}: добавь хотя бы один специальный символ.`);
    return true;
  }
  const authPasswordConfirm = document.getElementById('kdsAuthPasswordConfirm');
  const authPasswordRules = document.getElementById('kdsAuthPasswordRules');
  const authPasswordMatch = document.getElementById('kdsAuthPasswordMatch');
  function updateAuthPasswordGuidance() {
    const visible = mode === 'register' || recoveryMode;
    if (authPasswordRules) authPasswordRules.hidden = !visible || !!emailOtpPending;
    if (authPasswordConfirm) {
      authPasswordConfirm.hidden = !visible || !!emailOtpPending;
      authPasswordConfirm.required = visible && !emailOtpPending;
    }
    const confirmLabel = document.getElementById('kdsAuthPasswordConfirmLabel');
    if (confirmLabel) confirmLabel.hidden = !visible || !!emailOtpPending;
    if (authPasswordInput) renderKdsPasswordChecklist(authPasswordInput, authPasswordRules, authPasswordConfirm, authPasswordMatch);
  }
  authPasswordInput?.addEventListener('input', updateAuthPasswordGuidance);
  authPasswordConfirm?.addEventListener('input', updateAuthPasswordGuidance);
  function resetEmailOtpUi() {
    emailOtpPending = false;
    emailOtpEmail = '';
    if (authEmailInput) authEmailInput.disabled = false;
    if (authPasswordInput) { authPasswordInput.hidden = false; authPasswordInput.required = true; authPasswordInput.minLength = mode === 'register' ? 8 : 0; authPasswordInput.value = ''; }
    if (authPasswordLabel) authPasswordLabel.hidden = false;
    if (emailOtpStep) emailOtpStep.hidden = true;
    if (emailOtpButton) emailOtpButton.hidden = mode !== 'login';
    if (emailOtpCodeInput) emailOtpCodeInput.value = '';
    if (resetButton) resetButton.hidden = mode !== 'login';
    if (submit) submit.textContent = recoveryMode ? 'Сохранить пароль' : (mode === 'register' ? 'Зарегистрироваться' : 'Войти');
    updateAuthPasswordGuidance();
  }

  const signupStepper = document.getElementById('kdsAuthSignupStepper');
  const signupVerifyPanel = document.getElementById('kdsAuthSignupVerifyPanel');
  const signupEmailLabel = document.getElementById('kdsAuthSignupEmail');
  const signupOtpCodeInput = document.getElementById('kdsAuthSignupOtpCode');
  const signupVerifyCodeButton = document.getElementById('kdsAuthSignupVerifyCode');
  const signupStageButtons = [...document.querySelectorAll('[data-signup-stage]')];
  function setSignupStage(stage) {
    activeSignupStage = Number(stage) === 2 && pendingSignupEmail ? 2 : 1;
    if (signupStepper) signupStepper.hidden = true;
    signupStageButtons.forEach(button => {
      const n = Number(button.dataset.signupStage);
      const active = n === activeSignupStage;
      const done = n === 1 && activeSignupStage === 2;
      button.classList.toggle('is-active', active);
      button.classList.toggle('is-complete', done);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
      button.disabled = n === 2 ? !pendingSignupEmail : false;
    });
    const waiting = activeSignupStage === 2;
    if (signupVerifyPanel) signupVerifyPanel.hidden = true;
    if (form) form.hidden = waiting;
    if (googleButton) googleButton.hidden = waiting;
    if (switchButton) switchButton.hidden = waiting;
    if (resetButton) resetButton.hidden = waiting || mode !== 'login';
    if (title) title.textContent = waiting ? 'Подтверди почту' : (mode === 'register' ? 'Создание аккаунта' : 'Вход в аккаунт');
    if (gateMessage) gateMessage.textContent = waiting ? 'Остался один шаг до твоего аккаунта KADZI.' : (mode === 'register' ? 'Создай аккаунт KADZI STORE.' : 'Войди в свой аккаунт KADZI STORE.');
    if (signupEmailLabel && pendingSignupEmail) signupEmailLabel.textContent = pendingSignupEmail;
    if (!waiting && signupOtpCodeInput) signupOtpCodeInput.value = '';
    if (signupVerifyCodeButton) signupVerifyCodeButton.disabled = !waiting || !/^\d{8}$/.test(String(signupOtpCodeInput?.value || '').trim());
  }
  signupStageButtons.forEach(button => button.addEventListener('click', () => {
    const stage = Number(button.dataset.signupStage);
    if (stage === 1) {
      const email = pendingSignupEmail;
      pendingSignupEmail = '';
      setSignupStage(1);
      if (authEmailInput && email) authEmailInput.value = email;
      if (form) form.hidden = false;
      if (switchButton) switchButton.hidden = false;
      if (googleButton) googleButton.hidden = false;
    } else if (pendingSignupEmail) setSignupStage(2);
  }));
  if (signupOtpCodeInput) signupOtpCodeInput.addEventListener('input', () => {
    signupOtpCodeInput.value = signupOtpCodeInput.value.replace(/\D/g, '').slice(0, 8);
    if (signupVerifyCodeButton) signupVerifyCodeButton.disabled = !pendingSignupEmail || !/^\d{8}$/.test(signupOtpCodeInput.value);
  });
  if (signupVerifyCodeButton) signupVerifyCodeButton.addEventListener('click', async () => {
    const email = pendingSignupEmail;
    const token = String(signupOtpCodeInput?.value || '').trim();
    if (!email) { showStatus('Сначала отправь регистрацию заново.', true); return; }
    if (!/^\d{8}$/.test(token)) { showStatus('Введи действующий 8-значный код из письма.', true); signupOtpCodeInput?.focus(); return; }
    signupVerifyCodeButton.disabled = true;
    signupVerifyCodeButton.textContent = 'Проверяем…';
    try {
      showStatus('Проверяем код и завершаем регистрацию…');
      const { data, error } = await client.auth.verifyOtp({ email, token, type: 'email' });
      if (error) throw error;
      const verifiedSession = data?.session;
      if (!verifiedSession?.access_token) throw new Error('Код принят, но вход не завершился. Попробуй войти через почту ещё раз.');
      pendingSignupEmail = '';
      if (signupOtpCodeInput) signupOtpCodeInput.value = '';
    if (signupVerifyPanel) signupVerifyPanel.hidden = true;
      session = verifiedSession;
      showStatus('Почта подтверждена. Завершаем настройку аккаунта…');
      const readyProfile = await completeAuthenticatedState(verifiedSession);
      if (readyProfile) location.reload();
    } catch (error) {
      showStatus(authEmailErrorMessage(error, 'Не удалось подтвердить почту. Проверь код и попробуй ещё раз.'), true);
    } finally {
      signupVerifyCodeButton.textContent = 'Подтвердить код';
      signupVerifyCodeButton.disabled = !pendingSignupEmail || !/^\d{8}$/.test(String(signupOtpCodeInput?.value || '').trim());
    }
  });
  const signupResendButton = document.getElementById('kdsAuthSignupResend');
  let signupResendCooldownUntil = 0;
  let signupResendCooldownTimer = null;
  function updateSignupResendCooldown() {
    if (!signupResendButton) return;
    const remaining = Math.max(0, Math.ceil((signupResendCooldownUntil - Date.now()) / 1000));
    if (remaining > 0) {
      signupResendButton.disabled = true;
      signupResendButton.textContent = `Повторить через ${remaining} сек`;
    } else {
      signupResendButton.disabled = false;
      signupResendButton.textContent = 'Отправить письмо ещё раз';
      if (signupResendCooldownTimer) clearInterval(signupResendCooldownTimer);
      signupResendCooldownTimer = null;
    }
  }
  function startSignupResendCooldown(seconds = 60) {
    signupResendCooldownUntil = Date.now() + Math.max(1, Number(seconds) || 60) * 1000;
    if (signupResendCooldownTimer) clearInterval(signupResendCooldownTimer);
    updateSignupResendCooldown();
    signupResendCooldownTimer = setInterval(updateSignupResendCooldown, 1000);
  }
  if (signupResendButton) signupResendButton.addEventListener('click', async () => {
    if (!pendingSignupEmail || signupResendButton.disabled) return;
    startSignupResendCooldown(60);
    signupResendButton.textContent = 'Отправляем…';
    try {
      const { error } = await client.auth.resend({
        type: 'signup', email: pendingSignupEmail,
        options: { emailRedirectTo: `${location.origin}/` }
      });
      if (error) throw error;
      if (signupOtpCodeInput) signupOtpCodeInput.value = '';
      if (signupVerifyCodeButton) signupVerifyCodeButton.disabled = true;
      showStatus('Письмо отправлено повторно. Открой ссылку подтверждения в письме, чтобы завершить регистрацию.');
    } catch (error) {
      showStatus(authEmailErrorMessage(error, 'Не удалось отправить письмо повторно.'), true);
    } finally {
      updateSignupResendCooldown();
    }
  });
  const signupBackButton = document.getElementById('kdsAuthSignupBack');
  if (signupBackButton) signupBackButton.addEventListener('click', () => {
    const email = pendingSignupEmail;
    pendingSignupEmail = '';
    if (signupOtpCodeInput) signupOtpCodeInput.value = '';
    if (signupVerifyCodeButton) signupVerifyCodeButton.disabled = true;
    setMode('register');
    if (authEmailInput && email) authEmailInput.value = email;
    showStatus('Проверь данные и отправь регистрацию ещё раз.');
  });

  const setMode = next => {
    recoveryMode = false;
    setMfaLoginUi(false);
    const mfaStep = document.getElementById('kdsMfaLoginStep'); if (mfaStep) mfaStep.hidden = true;
    mode = next === 'register' ? 'register' : 'login';
    pendingSignupEmail = '';
    if (signupResendCooldownTimer) clearInterval(signupResendCooldownTimer);
    signupResendCooldownTimer = null;
    signupResendCooldownUntil = 0;
    if (signupResendButton) { signupResendButton.disabled = false; signupResendButton.textContent = 'Отправить письмо ещё раз'; }
    if (signupOtpCodeInput) signupOtpCodeInput.value = '';
    resetEmailOtpUi();
    if (title) title.textContent = mode === 'register' ? 'Создание аккаунта' : 'Вход в аккаунт';
    if (submit) submit.textContent = mode === 'register' ? 'Зарегистрироваться' : 'Войти';
    if (usernameWrap) usernameWrap.hidden = mode !== 'register';
    if (legalWrap) legalWrap.hidden = mode !== 'register';
    const pass = authPasswordInput;
    const passConfirm = document.getElementById('kdsAuthPasswordConfirm');
    if (pass) { pass.autocomplete = mode === 'register' ? 'new-password' : 'current-password'; pass.placeholder = mode === 'register' ? 'Придумай сложный пароль' : 'Пароль аккаунта'; pass.minLength = mode === 'register' ? 8 : 0; pass.required = true; }
    if (passConfirm) { passConfirm.value = ''; passConfirm.hidden = mode !== 'register'; passConfirm.required = mode === 'register'; }
    if (authPasswordLabel) authPasswordLabel.hidden = false;
    const authGate = document.getElementById('gate');
    if (authGate) { authGate.classList.toggle('kds-auth-register-active', mode === 'register'); authGate.classList.remove('kds-auth-recovery-active'); }
    updateAuthPasswordGuidance();
    if (signupStepper) signupStepper.hidden = true;
    if (signupVerifyPanel) signupVerifyPanel.hidden = true;
    if (form) form.hidden = false;
    if (mode === 'register') setSignupStage(1);
    else { if (signupVerifyPanel) signupVerifyPanel.hidden = true; if (form) form.hidden = false; if (googleButton) googleButton.hidden = false; }
    if (emailOtpButton) emailOtpButton.hidden = mode !== 'login';
    if (emailOtpStep) emailOtpStep.hidden = true;
    if (passConfirm && mode !== 'register') { passConfirm.hidden = true; passConfirm.required = false; passConfirm.value = ''; }
    if (switchButton) { switchButton.hidden = false; switchButton.textContent = mode === 'register' ? 'Уже есть аккаунт? Войти' : 'Нет аккаунта? Зарегистрироваться'; }
    if (googleButton) googleButton.hidden = false;
    if (resetButton) resetButton.hidden = mode !== 'login';
    if (usernameStep) usernameStep.hidden = true;
    showStatus('');
  };
  function showPasswordRecovery() {
    recoveryMode = true;
    mode = 'recovery';
    pendingSignupEmail = '';
    if (signupStepper) signupStepper.hidden = true;
    if (signupVerifyPanel) signupVerifyPanel.hidden = true;
    if (title) title.textContent = 'Новый пароль';
    if (gateMessage) gateMessage.textContent = 'Задай новый пароль для своего аккаунта KADZI STORE.';
    if (submit) submit.textContent = 'Сохранить пароль';
    if (usernameWrap) usernameWrap.hidden = true;
    if (legalWrap) legalWrap.hidden = true;
    resetEmailOtpUi();
    const pass = authPasswordInput;
    const passConfirm = document.getElementById('kdsAuthPasswordConfirm');
    if (pass) { pass.value = ''; pass.hidden = false; pass.required = true; pass.minLength = 8; pass.autocomplete = 'new-password'; pass.placeholder = 'Новый пароль · 8+ символов и сложный состав'; }
    if (authPasswordLabel) authPasswordLabel.hidden = false;
    if (emailOtpButton) emailOtpButton.hidden = true;
    if (emailOtpStep) emailOtpStep.hidden = true;
    if (passConfirm) { passConfirm.hidden = false; passConfirm.required = true; passConfirm.value = ''; passConfirm.placeholder = 'Повтори новый пароль'; }
    const authGate = document.getElementById('gate'); if (authGate) { authGate.classList.add('kds-auth-recovery-active'); authGate.classList.remove('kds-auth-register-active'); }
    updateAuthPasswordGuidance();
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
    auth: { storageKey: 'sb-yyqryyhrxnscvtyfcoqt-auth-token', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }
  });
  window.kdsSupabase = client;

  async function attachPendingMediaReferral() {
    const code = readFirstTouch();
    if (!code || !session?.access_token) return;
    try {
      const { data, error } = await client.functions.invoke('kds-marketplace', {
        body: { action: 'media_partner_attach_referral', referral_code: code }
      });
      if (error) throw error;
      if (data?.success === true || ['already_attributed','not_eligible','partner_not_found','partner_not_active','self_referral','existing_buyer','invalid_code'].includes(data?.reason)) {
        // Keep the first-touch marker for its 30-day lifetime; the server-side account attribution is immutable.
      }
      if (data?.success === true) window.dispatchEvent(new CustomEvent('kds:media-referral-attached'));
    } catch (error) {
      console.warn('KADZI partner referral attribution:', error?.message || error);
    }
  }

  async function fetchProfile() {
    const started = performance.now();
    try {
      const { data, error } = await client.rpc('kds_auth_get_profile');
      if (error) throw new Error(error.message || 'Не удалось загрузить профиль KADZI.');
      return data;
    } finally {
      window.kdsPerfMark?.('auth-profile-rpc', performance.now() - started);
    }
  }
  let accessEventRecordedUserId = '';
  async function detectWebDeviceModel() {
    let model = '';
    try {
      const highEntropy = await navigator.userAgentData?.getHighEntropyValues?.(['model']);
      model = String(highEntropy?.model || '').trim().slice(0, 100);
    } catch (_) {}
    if (!model) {
      const ua = String(navigator.userAgent || '');
      const android = ua.match(/Android[^;)]*;\s*([^;)]+)/i);
      if (android) model = android[1].replace(/\s+Build\/.*$/i, '').replace(/\s+wv$/i, '').trim().slice(0, 100);
    }
    if (/^(android|iphone|ipad|unknown|k|generic)$/i.test(model)) return '';
    return model;
  }
  async function recordWebsiteAccessEvent(userProfile) {
    const userId = String(userProfile?.id || '');
    const accessToken = session?.access_token || '';
    if (!userId || !accessToken || userProfile?.legal_accepted !== true || accessEventRecordedUserId === userId) return;
    // Mark before the request to avoid duplicate calls from repeated auth callbacks.
    accessEventRecordedUserId = userId;
    try {
      const deviceModel = await detectWebDeviceModel();
      const response = await nativeFetch(`${SUPABASE_URL}/functions/v1/kds-access-log`, {
        method: 'POST',
        cache: 'no-store',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          'apikey': SUPABASE_KEY,
          'Authorization': `Bearer ${accessToken}`
        },
        body: JSON.stringify({ device_model: deviceModel })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.success !== true) throw new Error(data.error || `HTTP_${response.status}`);
    } catch (error) {
      accessEventRecordedUserId = '';
      console.warn('KADZI website access event was not recorded:', error?.message || error);
    }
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
  window.__kdsUpdateAuthSessionForAdmin = async nextSession => {
    if (!nextSession?.access_token) return false;
    session = nextSession;
    window.__kdsAuthSession = nextSession;
    await refreshWebAdminStatus();
    return window.__kdsWebIsAdmin === true;
  };
  function maskKdsEmail(email) {
    const parts = String(email || '').split('@');
    if (parts.length !== 2 || !parts[0] || !parts[1]) return 'Почта аккаунта';
    const name = parts[0];
    return (name.length <= 2 ? name[0] + '*' : name.slice(0, 2) + '***') + '@' + parts[1];
  }
  const accountEmailStageButtons = [...document.querySelectorAll('[data-email-stage]')];
  const accountEmailStage1 = document.getElementById('kdsAccountEmailStage1');
  const accountEmailStage2 = document.getElementById('kdsAccountEmailStage2');
  const accountEmailPendingTarget = document.getElementById('kdsAccountEmailPendingTarget');
  const accountEmailPendingStatus = document.getElementById('kdsAccountEmailPendingStatus');
  let activeAccountEmailStage = 1;
  function setAccountEmailStage(stage) {
    const requested = accountEmailChangeRequested || accountEmailChangeCompleted;
    if (Number(stage) === 2 && !requested) return;
    activeAccountEmailStage = Number(stage) === 2 ? 2 : 1;
    accountEmailStageButtons.forEach(button => {
      const n = Number(button.dataset.emailStage);
      const active = n === activeAccountEmailStage;
      const done = n === 1 ? requested : accountEmailChangeCompleted;
      button.classList.toggle('is-active', active);
      button.classList.toggle('is-complete', done);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
      button.disabled = n === 2 ? !requested : false;
    });
    if (accountEmailStage1) accountEmailStage1.hidden = activeAccountEmailStage !== 1;
    if (accountEmailStage2) accountEmailStage2.hidden = activeAccountEmailStage !== 2;
  }
  accountEmailStageButtons.forEach(button => button.addEventListener('click', () => setAccountEmailStage(button.dataset.emailStage)));
  function refreshAccountEmailStatus() {
    const currentEmailNode = document.getElementById('kdsAccountCurrentEmail');
    const pendingEmailNode = document.getElementById('kdsAccountEmailStatus');
    const newEmailInput = document.getElementById('kdsAccountNewEmail');
    const currentEmail = String(session?.user?.email || '').trim();
    const pendingEmail = String(session?.user?.new_email || '').trim();
    if (currentEmailNode) currentEmailNode.textContent = currentEmail ? `Текущая почта: ${maskKdsEmail(currentEmail)}` : 'Почта аккаунта не указана.';
    if (pendingEmail) {
      pendingAccountEmailTarget = pendingEmail;
      accountEmailChangeRequested = true;
      accountEmailChangeCompleted = false;
      try { sessionStorage.setItem('kds_auth_email_change_pending', pendingEmail); } catch (_) {}
    }
    if (newEmailInput && pendingEmail && !newEmailInput.value) newEmailInput.value = pendingEmail;
    if (accountEmailChangeRequested && pendingAccountEmailTarget && currentEmail.toLowerCase() === pendingAccountEmailTarget.toLowerCase() && !pendingEmail) {
      accountEmailChangeCompleted = true;
      try { sessionStorage.removeItem('kds_auth_email_change_pending'); } catch (_) {}
      if (pendingEmailNode) pendingEmailNode.textContent = `Почта для входа успешно изменена на ${maskKdsEmail(currentEmail)}. Оба подтверждения пройдены.`;
      if (accountEmailPendingStatus) accountEmailPendingStatus.textContent = '✓ Новый адрес подтверждён. Проверка старого и нового адресов завершена.';
    } else if (accountEmailChangeRequested && pendingAccountEmailTarget) {
      if (pendingEmailNode) pendingEmailNode.textContent = `Ожидает подтверждения: ${maskKdsEmail(currentEmail)} и ${maskKdsEmail(pendingAccountEmailTarget)}. Подтверди оба письма.`;
      if (accountEmailPendingStatus) accountEmailPendingStatus.textContent = 'Ожидаем подтверждения по двум письмам. После обоих переходов статус обновится автоматически при следующей загрузке аккаунта.';
    }
    if (accountEmailPendingTarget && pendingAccountEmailTarget) accountEmailPendingTarget.textContent = `Подтверждения отправлены на ${maskKdsEmail(currentEmail)} и ${maskKdsEmail(pendingAccountEmailTarget)}. Открой оба письма и подтверди каждый адрес.`;
    setAccountEmailStage(accountEmailChangeRequested ? 2 : 1);
  }
  function hasGoogleAuthIdentity(user) {
    const providers = new Set();
    const primary = String(user?.app_metadata?.provider || '').toLowerCase();
    if (primary) providers.add(primary);
    for (const provider of Array.isArray(user?.app_metadata?.providers) ? user.app_metadata.providers : []) {
      providers.add(String(provider || '').toLowerCase());
    }
    for (const identity of Array.isArray(user?.identities) ? user.identities : []) {
      providers.add(String(identity?.provider || '').toLowerCase());
    }
    return providers.has('google');
  }
  function refreshPasswordMethods() {
    if (accountPasswordCard && hasGoogleAuthIdentity(session?.user)) {
      accountPasswordCard.hidden = true;
      return;
    }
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
        PASSWORD_CHANGE_DAILY_LIMIT: 'Пароль уже менялся за последние 24 часа. Следующую смену можно выполнить после окончания этого срока.',
        TELEGRAM_NOT_LINKED: 'Сначала привяжи Telegram в настройках уведомлений.',
        ACCOUNT_EMAIL_NOT_VERIFIED: 'Почта аккаунта не подтверждена. Выбери Telegram или подтверди почту.',
        PASSWORD_CODE_INVALID: 'Неверный код. Проверь сообщение и попробуй ещё раз.',
        PASSWORD_CODE_EXPIRED: 'Код истёк. Запроси новый.',
        PASSWORD_CODE_ATTEMPTS_EXCEEDED: 'Слишком много попыток. Запроси новый код.',
        PASSWORD_CODE_REQUIRED: 'Сначала подтверди восьмизначный код.',
        PASSWORD_CODE_DELIVERY_FAILED: 'Не удалось отправить код. Попробуй другой способ или обратись в поддержку.',
        PASSWORD_UPDATE_FAILED: 'Не удалось сохранить пароль. Запроси новый код и повтори попытку.',
        PASSWORD_REAUTHENTICATION_REQUIRED: 'Для безопасности нужно повторно подтвердить вход. Введи код из письма.',
        PASSWORD_CURRENT_REQUIRED: 'Введи текущий пароль этого аккаунта.',
        PASSWORD_CURRENT_INVALID: 'Текущий пароль указан неверно.',
        GOOGLE_PASSWORD_CHANGE_DISABLED: 'Для аккаунта, созданного через Google, смена пароля через KADZI недоступна. Используй вход через Google.',
        EMAIL_DELIVERY_NOT_CONFIGURED: 'Отправка кода на почту временно недоступна. Попробуй позже или обратись в поддержку.',
        MFA_REQUIRED: 'Этот аккаунт защищён Google Authenticator. Подтверди вход шестизначным кодом, затем повтори действие смены пароля.'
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
  async function listVerifiedTotpFactors() {
    const { data, error } = await client.auth.mfa.listFactors();
    if (error) throw error;
    return Array.isArray(data?.totp) ? data.totp.filter(f => f.status === 'verified') : [];
  }
  function setMfaLoginUi(show, message) {
    const authGate = document.getElementById('gate');
    if (authGate) authGate.classList.toggle('kds-auth-mfa-active', !!show);
    const step = document.getElementById('kdsMfaLoginStep');
    if (step) step.hidden = !show;
    if (form) form.hidden = show;
    if (googleButton) googleButton.hidden = show;
    if (switchButton) switchButton.hidden = show;
    if (resetButton) resetButton.hidden = show;
    if (show && usernameStep) usernameStep.hidden = true;
    const close = document.getElementById('kdsAuthClose');
    if (close) close.hidden = show;
    if (title && show) title.textContent = 'Подтверждение входа';
    if (gateMessage && show) gateMessage.textContent = message || 'Введи шестизначный код из Google Authenticator.';
    if (!show && close) close.hidden = false;
    if (!show && title) title.textContent = mode === 'register' ? 'Создание аккаунта' : 'Вход в аккаунт';
  }
  async function ensureMfaForLogin(currentSession) {
    const { data: assurance, error: assuranceError } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assuranceError) throw assuranceError;
    if (assurance?.nextLevel !== 'aal2' || assurance?.currentLevel === 'aal2') return true;
    const factors = await listVerifiedTotpFactors();
    if (!factors.length) return true;
    mfaPendingSession = currentSession;
    setMfaLoginUi(true, 'Этот аккаунт защищён Authenticator. Подтверди вход одноразовым кодом.');
    showGate('Заверши вход шестизначным кодом из приложения Authenticator.');
    setMfaLoginUi(true, 'Этот аккаунт защищён Authenticator. Подтверди вход одноразовым кодом.');
    document.getElementById('kdsMfaLoginCode')?.focus();
    return false;
  }
  async function refreshMfaSettings() {
    const card = document.getElementById('kdsAccountMfaCard');
    if (!card || !window.__kdsWebAuthenticated || !window.__kdsWebLegalAccepted) return;
    card.hidden = false;
    const status = document.getElementById('kdsMfaStatus');
    const start = document.getElementById('kdsMfaStart');
    const setup = document.getElementById('kdsMfaSetup');
    const disable = document.getElementById('kdsMfaDisable');
    try {
      const factors = await listVerifiedTotpFactors();
      if (factors.length) {
        mfaEnrollment = { factorId: factors[0].id, verified: true };
        if (status) status.textContent = 'Двухэтапная защита включена. Код из приложения потребуется при входе и подтверждении смены пароля.';
        if (start) { start.hidden = false; start.textContent = 'Отключить Authenticator'; }
        if (setup) setup.hidden = true;
        if (disable) disable.hidden = true;
      } else {
        mfaEnrollment = null;
        if (status) status.textContent = 'Дополнительная защита пока не подключена.';
        if (start) { start.hidden = false; start.textContent = 'Подключить Authenticator'; }
      }
    } catch (error) { if (status) status.textContent = error.message || 'Не удалось проверить настройки Authenticator.'; }
  }
  function setMfaButtonLoading(button, loading) {
    if (!button) return;
    if (loading) {
      button.disabled = true;
      button.classList.add('kds-mfa-loading');
      button.setAttribute('aria-busy', 'true');
    } else {
      button.disabled = false;
      button.classList.remove('kds-mfa-loading');
      button.removeAttribute('aria-busy');
    }
  }

  const mfaStartButton = document.getElementById('kdsMfaStart');
  if (mfaStartButton) mfaStartButton.addEventListener('click', async () => {
    const status = document.getElementById('kdsMfaStatus');
    const setup = document.getElementById('kdsMfaSetup');
    const disable = document.getElementById('kdsMfaDisable');
    setMfaButtonLoading(mfaStartButton, true);
    try {
      const factors = await listVerifiedTotpFactors();
      if (factors.length) {
        mfaEnrollment = { factorId: factors[0].id, verified: true };
        if (disable) disable.hidden = false;
        if (setup) setup.hidden = true;
        if (status) status.textContent = 'Для отключения подтверди действие текущим кодом из приложения.';
      } else {
        const { data, error } = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'KADZI STORE' });
        if (error) throw error;
        if (!data?.id || !data?.totp?.secret) throw new Error('Не удалось подготовить приложение Authenticator. Попробуй ещё раз.');
        mfaEnrollment = { factorId: data.id, verified: false };
        const qr = document.getElementById('kdsMfaQr');
        if (qr) { qr.removeAttribute('src'); qr.hidden = true; }
        const secret = document.getElementById('kdsMfaSecret');
        if (secret) secret.textContent = data.totp.secret;
        if (setup) setup.hidden = false;
        if (disable) disable.hidden = true;
        if (status) status.textContent = 'Введи секретный ключ в Google Authenticator, затем укажи шестизначный код из этого приложения.';
        document.getElementById('kdsMfaSetupCode')?.focus();
      }
    } catch (error) { if (status) status.textContent = error.message || 'Не удалось начать настройку Authenticator.'; }
    finally { setMfaButtonLoading(mfaStartButton, false); }
  });
  const mfaCopySecretButton = document.getElementById('kdsMfaCopySecret');
  if (mfaCopySecretButton) mfaCopySecretButton.addEventListener('click', async () => {
    const secret = document.getElementById('kdsMfaSecret')?.textContent || '';
    const status = document.getElementById('kdsMfaStatus');
    if (!secret) { if (status) status.textContent = 'Секретный ключ пока не создан.'; return; }
    setMfaButtonLoading(mfaCopySecretButton, true);
    try { await navigator.clipboard.writeText(secret); if (status) status.textContent = 'Ключ скопирован. Добавь его в Google Authenticator.'; }
    catch (_) { if (status) status.textContent = 'Не удалось скопировать ключ. Выдели его и скопируй вручную.'; }
    finally { setMfaButtonLoading(mfaCopySecretButton, false); }
  });
  const mfaVerifySetup = document.getElementById('kdsMfaVerifySetup');
  if (mfaVerifySetup) mfaVerifySetup.addEventListener('click', async () => {
    const code = String(document.getElementById('kdsMfaSetupCode')?.value || '').trim();
    const status = document.getElementById('kdsMfaStatus');
    if (!mfaEnrollment?.factorId || !/^\d{6}$/.test(code)) { if (status) status.textContent = 'Введи шестизначный код из Google Authenticator.'; return; }
    setMfaButtonLoading(mfaVerifySetup, true);
    try {
      const challenge = await client.auth.mfa.challenge({ factorId: mfaEnrollment.factorId });
      if (challenge.error) throw challenge.error;
      const { data, error } = await client.auth.mfa.verify({ factorId: mfaEnrollment.factorId, challengeId: challenge.data.id, code });
      if (error) throw error;
      const current = data?.session || (await client.auth.getSession()).data?.session || session;
      session = current; window.__kdsAuthSession = current;
      mfaEnrollment.verified = true;
      if (status) status.textContent = 'Authenticator успешно подключён. Двухэтапная защита включена.';
      document.getElementById('kdsMfaSetup').hidden = true;
      await refreshMfaSettings();
      await refreshWebAdminStatus();
    } catch (error) { if (status) status.textContent = error.message || 'Код не принят. Проверь время на телефоне и попробуй ещё раз.'; }
    finally { setMfaButtonLoading(mfaVerifySetup, false); }
  });
  const mfaCancelSetupButton = document.getElementById('kdsMfaCancelSetup');
  if (mfaCancelSetupButton) mfaCancelSetupButton.addEventListener('click', async () => {
    const status = document.getElementById('kdsMfaStatus');
    setMfaButtonLoading(mfaCancelSetupButton, true);
    try { if (mfaEnrollment?.factorId && !mfaEnrollment.verified) await client.auth.mfa.unenroll({ factorId: mfaEnrollment.factorId }); }
    catch (_) {}
    finally { setMfaButtonLoading(mfaCancelSetupButton, false); }
    mfaEnrollment = null; document.getElementById('kdsMfaSetup').hidden = true; document.getElementById('kdsMfaSetupCode').value = '';
    if (status) status.textContent = 'Настройка Authenticator отменена.';
  });
  document.getElementById('kdsMfaConfirmDisable')?.addEventListener('click', async () => {
    const code = String(document.getElementById('kdsMfaDisableCode')?.value || '').trim();
    const status = document.getElementById('kdsMfaStatus');
    if (!mfaEnrollment?.factorId || !/^\d{6}$/.test(code)) { if (status) status.textContent = 'Введи действующий шестизначный код.'; return; }
    const button = document.getElementById('kdsMfaConfirmDisable'); setMfaButtonLoading(button, true);
    try {
      const challenge = await client.auth.mfa.challenge({ factorId: mfaEnrollment.factorId });
      if (challenge.error) throw challenge.error;
      const verified = await client.auth.mfa.verify({ factorId: mfaEnrollment.factorId, challengeId: challenge.data.id, code });
      if (verified.error) throw verified.error;
      const { error } = await client.auth.mfa.unenroll({ factorId: mfaEnrollment.factorId });
      if (error) throw error;
      const refreshed = await client.auth.refreshSession();
      if (refreshed.error) throw refreshed.error;
      session = refreshed.data.session || session; window.__kdsAuthSession = session; mfaEnrollment = null;
      document.getElementById('kdsMfaDisable').hidden = true; document.getElementById('kdsMfaDisableCode').value = '';
      if (status) status.textContent = 'Двухэтапная защита отключена.';
      await refreshMfaSettings();
    } catch (error) { if (status) status.textContent = error.message || 'Не удалось отключить Authenticator.'; }
    finally { setMfaButtonLoading(button, false); }
  });
  const mfaLoginCodeInput = document.getElementById('kdsMfaLoginCode');
  if (mfaLoginCodeInput) {
    mfaLoginCodeInput.addEventListener('input', () => {
      const digits = String(mfaLoginCodeInput.value || '').replace(/\D/g, '').slice(0, 6);
      if (mfaLoginCodeInput.value !== digits) mfaLoginCodeInput.value = digits;
    });
    mfaLoginCodeInput.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        document.getElementById('kdsMfaLoginVerify')?.click();
      }
    });
  }
  document.getElementById('kdsMfaLoginVerify')?.addEventListener('click', async () => {
    if (mfaLoginBusy) return;
    const code = String(document.getElementById('kdsMfaLoginCode')?.value || '').trim();
    if (!/^\d{6}$/.test(code)) { showStatus('Введи шестизначный код из Google Authenticator.', true); return; }
    const button = document.getElementById('kdsMfaLoginVerify'); mfaLoginBusy = true; setMfaButtonLoading(button, true);
    try {
      const factors = await listVerifiedTotpFactors();
      if (!factors.length) throw new Error('В аккаунте не найден подключённый Authenticator. Обнови страницу и войди снова.');
      const factorId = factors[0].id;
      const challenge = await client.auth.mfa.challenge({ factorId });
      if (challenge.error) throw challenge.error;
      const { data, error } = await client.auth.mfa.verify({ factorId, challengeId: challenge.data.id, code });
      if (error) throw error;
      const nextSession = data?.session || (await client.auth.getSession()).data?.session || mfaPendingSession;
      if (!nextSession?.access_token) throw new Error('Не удалось обновить сессию после подтверждения. Войди снова.');
      mfaPendingSession = null; document.getElementById('kdsMfaLoginStep').hidden = true;
      setMfaLoginUi(false); await completeAuthenticatedState(nextSession);
      document.getElementById('kdsMfaLoginCode').value = '';
    } catch (error) { showStatus(error.message || 'Код Authenticator не принят.', true); }
    finally { mfaLoginBusy = false; setMfaButtonLoading(button, false); }
  });

  async function completeAuthenticatedState(currentSession) {
    session = currentSession;
    if (!session?.access_token) { if (accountPasswordCard) accountPasswordCard.hidden = true; if (accountEmailCard) accountEmailCard.hidden = true; showGate(); return null; }
    window.__kdsAuthSession = session;
    if (recoveryMode) {
      try { if (!(await ensureMfaForLogin(session))) return null; }
      catch (mfaError) { showGate('Сначала подтверди вход через Authenticator.'); showStatus(mfaError.message || 'Ошибка Authenticator.', true); return null; }
      showPasswordRecovery(); return null;
    }
    try { if (!(await ensureMfaForLogin(session))) return null; }
    catch (mfaError) { showGate('Не удалось проверить двухэтапную защиту. Попробуй войти снова.'); showStatus(mfaError.message || 'Ошибка Authenticator.', true); return null; }
    if (accountPasswordCard) accountPasswordCard.hidden = true;
    if (accountEmailCard) accountEmailCard.hidden = true;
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
    // Record the authenticated website access after the current Privacy Policy has been accepted.
    recordWebsiteAccessEvent(profile);
    attachPendingMediaReferral().catch(() => {});
    if (accountPasswordCard) accountPasswordCard.hidden = false;
    if (accountEmailCard) accountEmailCard.hidden = false;
    refreshAccountEmailStatus();
    refreshPasswordMethods();

    // Keep only security-critical checks (session assurance, profile and legal state)
    // on the menu path. Admin discovery and the settings card are not prerequisites
    // for browsing the store and used to add another slow auth/me round trip.
    window.__kdsWebAdminReady = new Promise(resolve => {
      const run = () => refreshWebAdminStatus().then(value => {
        window.dispatchEvent(new CustomEvent('kds:web-admin-ready', { detail: { isAdmin: value === true } }));
        resolve(value === true);
      }).catch(() => resolve(false));
      if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 1800 });
      else window.setTimeout(run, 900);
    });
    window.__kdsMfaSettingsReady = new Promise(resolve => {
      const run = () => Promise.resolve(refreshMfaSettings()).catch(() => {}).finally(resolve);
      if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 2400 });
      else window.setTimeout(run, 1400);
    });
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
    const parsedUrl = new URL(rawUrl, location.href);
    const sameOrigin = parsedUrl.origin === location.origin;
    const path = parsedUrl.pathname;
    const isProxyFunction = sameOrigin && (
      /^\/api\/supabase\/functions\/v1\//i.test(path) ||
      /^\/api\/public\/(store|marketplace|stats)\/?$/i.test(path)
    );
    const isDirectFunction = /yyqryyhrxnscvtyfcoqt\.supabase\.co\/functions\/v1\//i.test(rawUrl);
    const isKdsFunction = isProxyFunction || isDirectFunction;
    if (!isKdsFunction) return nativeFetch(input, init);

    await window.__kdsAuthReady;
    const requestMethod = String(init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const functionPathMatch = path.match(/\/functions\/v1\/([^/]+)/i);
    const publicRouteNames = {
      '/api/public/store': 'kds-api-v9',
      '/api/public/marketplace': 'kds-marketplace',
      '/api/public/stats': 'kds-public-stats'
    };
    const functionName = functionPathMatch?.[1] || publicRouteNames[path.replace(/\/$/, '')] || '';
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
    if (!headers.has('apikey')) headers.set('apikey', SUPABASE_KEY);
    headers.delete('X-Telegram-Init-Data');
    if (authenticated && !isPublicStats) headers.set('Authorization', `Bearer ${session.access_token}`);
    else headers.delete('Authorization');
    let response = await nativeFetch(input, { ...init, headers });
    if (!authenticated) return response;
    const failure = response.status === 401 || response.status === 403
      ? await response.clone().json().catch(() => ({})) : {};
    if (response.status === 403 && failure?.error === 'MFA_REQUIRED') {
      try { await ensureMfaForLogin(session); } catch (_) {}
      return response;
    }
    if (response.status !== 401 || failure?.error !== 'AUTH_SESSION_INVALID') return response;
    if (!authRefreshPromise) {
      authRefreshPromise = (async () => {
        const refresh = await client.auth.refreshSession();
        if (refresh.error || !refresh.data?.session?.access_token) throw refresh.error || new Error('SESSION_REFRESH_FAILED');
        session = refresh.data.session;
        window.__kdsAuthSession = session;
        return session;
      })().finally(() => { authRefreshPromise = null; });
    }
    try {
      const freshSession = await authRefreshPromise;
      const retryHeaders = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
      if (!retryHeaders.has('apikey')) retryHeaders.set('apikey', SUPABASE_KEY);
      retryHeaders.delete('X-Telegram-Init-Data');
      retryHeaders.set('Authorization', `Bearer ${freshSession.access_token}`);
      response = await nativeFetch(input, { ...init, headers: retryHeaders });
      const retryFailure = response.status === 401
        ? await response.clone().json().catch(() => ({})) : {};
      if (response.status === 401 && retryFailure?.error === 'AUTH_SESSION_INVALID') {
        if (!authRetryNoticeShown) {
          authRetryNoticeShown = true;
          try { await client.auth.signOut({ scope: 'local' }); } catch (_) {}
          session = null; profile = null;
          window.__kdsAuthSession = null; window.__kdsAuthProfile = null;
          window.__kdsWebAuthenticated = false; window.__kdsWebLegalAccepted = false;
          setMode('login');
          showGate('Старую сессию не удалось восстановить. Войди в аккаунт KADZI STORE заново.');
          showStatus('Сессия была завершена. Повторный вход восстановит доступ к маркетплейсу и чатам.', true);
        }
        return new Response(JSON.stringify({ error: 'AUTH_REQUIRED', message: 'Сессия завершена. Войди в аккаунт повторно.' }), {
          status: 401, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
        });
      }
      if (response.ok && authRetryNoticeShown) authRetryNoticeShown = false;
      return response;
    } catch (refreshError) {
      if (!authRetryNoticeShown) {
        authRetryNoticeShown = true;
        try { await client.auth.signOut({ scope: 'local' }); } catch (_) {}
        session = null; profile = null;
        window.__kdsAuthSession = null; window.__kdsAuthProfile = null;
        window.__kdsWebAuthenticated = false; window.__kdsWebLegalAccepted = false;
        setMode('login');
        showGate('Сессия устарела и не может быть обновлена. Войди в аккаунт KADZI STORE заново.');
        showStatus('Нужно повторно войти, чтобы восстановить защищённые запросы.', true);
      }
      return new Response(JSON.stringify({ error: 'AUTH_REQUIRED', message: 'Сессия истекла. Войди в аккаунт повторно.' }), {
        status: 401, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
      });
    }
  };

  if (switchButton) switchButton.addEventListener('click', () => setMode(mode === 'login' ? 'register' : 'login'));
  updateAuthPasswordGuidance();
  async function startEmailOtpSignIn() {
    if (emailOtpBusy || mode !== 'login') return;
    const email = authEmailInput?.value.trim() || '';
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showStatus('Сначала укажи электронную почту аккаунта.', true);
      authEmailInput?.focus();
      return;
    }
    emailOtpBusy = true;
    if (emailOtpButton) emailOtpButton.disabled = true;
    try {
      const { error } = await client.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false, emailRedirectTo: `${location.origin}/` }
      });
      if (error) throw error;
      if (authEmailInput) authEmailInput.disabled = true;
      if (emailOtpStep) emailOtpStep.hidden = false;
      if (emailOtpButton) emailOtpButton.hidden = true;
      if (authPasswordInput) { authPasswordInput.hidden = true; authPasswordInput.required = false; }
      if (authPasswordLabel) authPasswordLabel.hidden = true;
      if (resetButton) resetButton.hidden = true;
      showStatus(`Отправили ссылку для входа на ${email}. Открой письмо и нажми «Войти в KADZI STORE». Вводить код не нужно.`);
    } catch (error) {
      showStatus(authEmailErrorMessage(error, 'Не удалось отправить ссылку для входа.'), true);
    } finally {
      emailOtpBusy = false;
      if (emailOtpButton) emailOtpButton.disabled = false;
    }
  }
  if (emailOtpButton) emailOtpButton.addEventListener('click', startEmailOtpSignIn);
  if (emailOtpResendButton) emailOtpResendButton.addEventListener('click', startEmailOtpSignIn);
  if (emailOtpBackButton) emailOtpBackButton.addEventListener('click', () => { resetEmailOtpUi(); showStatus(''); });
  if (form) form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit) submit.disabled = true;
    const email = document.getElementById('kdsAuthEmail')?.value.trim() || '';
    const password = document.getElementById('kdsAuthPassword')?.value || '';
    const username = document.getElementById('kdsAuthUsername')?.value.trim() || '';
    try {
      if (recoveryMode) {
        const confirmation = document.getElementById('kdsAuthPasswordConfirm')?.value || '';
        validateKdsNewPassword(password, 'Новый пароль');
        if (password !== confirmation) throw new Error('Пароли не совпадают. Проверь оба поля.');
        if (!session?.access_token) throw new Error('Ссылка восстановления устарела. Запроси новую ссылку.');
        if (hasGoogleAuthIdentity(session?.user)) throw new Error('Для аккаунта, созданного через Google, смена пароля по email недоступна. Войди через Google.');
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
        validateKdsNewPassword(password);
        if (password !== String(authPasswordConfirm?.value || '')) throw new Error('Пароли не совпадают. Повтори пароль во втором поле.');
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
        // Supabase intentionally returns an obfuscated user with an empty identities
        // array when this email is already attached to an account. Do not show a
        // false "confirmation email sent" step for that response.
        if (Array.isArray(data?.user?.identities) && data.user.identities.length === 0) {
          try { localStorage.removeItem('kds_signup_legal_pending'); } catch (_) {}
          pendingSignupEmail = '';
          setMode('login');
          if (authEmailInput) authEmailInput.value = email;
          showStatus('Аккаунт с этой почтой уже существует. Войди тем способом, которым регистрировался: через Google или по email и паролю.', true);
          return;
        }
        if (data.session) {
          session = data.session;
          const readyProfile = await completeAuthenticatedState(session);
          if (readyProfile) location.reload();
        } else {
          pendingSignupEmail = email;
          setMode('register');
          pendingSignupEmail = email;
          showStatus(`Почти готово! Мы отправили письмо со ссылкой подтверждения на ${email}. Открой письмо и нажми «Подтвердить почту», чтобы завершить регистрацию. Если письма нет, проверь папку «Спам».`);
        }
      } else {
        showStatus('Выполняем вход…');
        const { data, error } = await client.auth.signInWithPassword({ email, password });
        if (error) {
          const message = String(error.message || '');
          if (/invalid login credentials/i.test(message)) {
            throw new Error('Не удалось войти. Проверь email и пароль. Если аккаунт создавался через Google, используй кнопку «Продолжить через Google».');
          }
          throw error;
        }
        const readyProfile = await completeAuthenticatedState(data.session);
        if (readyProfile) location.reload();
      }
    } catch (error) { showStatus(authEmailErrorMessage(error, 'Ошибка авторизации.'), true); }
    finally { if (submit) submit.disabled = false; }
  });
  // Email and Telegram identity changes are support-only. No self-service email mutation handler is registered.

  const accountPasswordForm = document.getElementById('kdsAccountPasswordForm');
  const passwordSendButton = document.getElementById('kdsPasswordSendCode');
  const passwordCodeStep = document.getElementById('kdsPasswordCodeStep');
  const passwordVerifyButton = document.getElementById('kdsPasswordVerifyCode');
  const passwordCodeInput = document.getElementById('kdsPasswordCode');
  const passwordIdentityVerifiedNote = document.getElementById('kdsPasswordIdentityVerified');
  const passwordStatus = document.getElementById('kdsAccountPasswordStatus');
  let passwordChangeChallengeId = null;
  let passwordCodeVerified = false;
  let passwordReauthenticationRequested = false;
  const currentPasswordInput = document.getElementById('kdsAccountCurrentPassword');
  const passwordReauthStep = document.getElementById('kdsPasswordReauthStep');
  const passwordReauthNonceInput = document.getElementById('kdsPasswordReauthNonce');
  const accountNewPasswordInput = document.getElementById('kdsAccountNewPassword');
  const accountNewPasswordConfirm = document.getElementById('kdsAccountNewPasswordConfirm');
  const accountPasswordRules = document.getElementById('kdsAccountPasswordRules');
  const accountPasswordMatch = document.getElementById('kdsAccountPasswordMatch');
  function updateAccountPasswordGuidance() {
    renderKdsPasswordChecklist(accountNewPasswordInput, accountPasswordRules, accountNewPasswordConfirm, accountPasswordMatch);
  }
  accountNewPasswordInput?.addEventListener('input', updateAccountPasswordGuidance);
  accountNewPasswordConfirm?.addEventListener('input', updateAccountPasswordGuidance);

  const passwordStageButtons = [...document.querySelectorAll('[data-password-stage]')];
  const passwordStage1 = document.getElementById('kdsPasswordStagePanel1');
  const passwordStage2 = document.getElementById('kdsPasswordStagePanel2');
  const passwordStage3Button = document.getElementById('kdsPasswordStage3');
  const passwordStage3Continue = document.getElementById('kdsPasswordReauthContinue');
  let activePasswordStage = 1;
  let passwordChangeSaved = false;
  function setPasswordStage(stage) {
    const next = Number(stage);
    if (next === 2 && !passwordCodeVerified && !passwordChangeSaved) return;
    if (next === 3 && (!passwordReauthenticationRequested || passwordChangeSaved)) return;
    activePasswordStage = next;
    passwordStageButtons.forEach(button => {
      const n = Number(button.dataset.passwordStage);
      const done = n === 1 ? passwordCodeVerified : n === 2 ? passwordChangeSaved : (passwordChangeSaved && passwordReauthenticationRequested);
      const active = n === activePasswordStage;
      button.classList.toggle('is-active', active);
      button.classList.toggle('is-complete', done);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
      button.disabled = n === 2 ? !passwordCodeVerified && !passwordChangeSaved : n === 3 ? !passwordReauthenticationRequested || passwordChangeSaved : false;
    });
    if (passwordStage1) passwordStage1.hidden = activePasswordStage !== 1;
    if (passwordStage2) passwordStage2.hidden = activePasswordStage !== 2;
    if (passwordReauthStep) passwordReauthStep.hidden = activePasswordStage !== 3 || !passwordReauthenticationRequested;
    if (passwordStage3Button) passwordStage3Button.hidden = !passwordReauthenticationRequested;
  }
  passwordStageButtons.forEach(button => button.addEventListener('click', () => setPasswordStage(button.dataset.passwordStage)));
  if (passwordStage3Continue) passwordStage3Continue.addEventListener('click', () => {
    const code = String(passwordReauthNonceInput?.value || '').trim();
    if (!/^\d{8}$/.test(code)) { if (passwordStatus) passwordStatus.textContent = 'Введи все 8 цифр кода подтверждения.'; passwordReauthNonceInput?.focus(); return; }
    setPasswordStage(2);
    if (passwordStatus) passwordStatus.textContent = 'Код введён. Теперь снова нажми «Сохранить новый пароль».';
    document.getElementById('kdsAccountPasswordSubmit')?.focus();
  });
  setPasswordStage(1);
  if (passwordSendButton) passwordSendButton.addEventListener('click', async () => {
    const selectedChannel = document.querySelector('input[name="kdsPasswordChannel"]:checked')?.value || '';
    if (!selectedChannel) { if (passwordStatus) passwordStatus.textContent = 'Для аккаунта не найден доступный способ подтверждения.'; return; }
    passwordSendButton.disabled = true;
    if (passwordStatus) passwordStatus.textContent = 'Отправляем одноразовый код…';
    try {
      const result = await passwordNotificationsRequest({ action: 'start_password_change_code', channel: selectedChannel });
      passwordChangeChallengeId = result.challenge_id;
      passwordCodeVerified = false;
      passwordChangeSaved = false;
      passwordReauthenticationRequested = false;
      setPasswordStage(1);
      if (passwordIdentityVerifiedNote) passwordIdentityVerifiedNote.hidden = true;
      if (passwordReauthStep) passwordReauthStep.hidden = true;
      if (passwordReauthNonceInput) passwordReauthNonceInput.value = '';
      if (currentPasswordInput) currentPasswordInput.value = '';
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
    if (!/^\d{8}$/.test(code)) { if (passwordStatus) passwordStatus.textContent = 'Введи восьмизначный код.'; return; }
    passwordVerifyButton.disabled = true;
    if (passwordStatus) passwordStatus.textContent = 'Проверяем код…';
    try {
      await passwordNotificationsRequest({ action: 'verify_password_change_code', challenge_id: passwordChangeChallengeId, code });
      passwordCodeVerified = true;
      passwordChangeSaved = false;
      if (passwordIdentityVerifiedNote) passwordIdentityVerifiedNote.hidden = false;
      if (accountPasswordForm) accountPasswordForm.hidden = false;
      if (passwordCodeStep) passwordCodeStep.hidden = true;
      if (passwordSendButton) passwordSendButton.hidden = true;
      document.querySelectorAll('input[name="kdsPasswordChannel"]').forEach(input => input.disabled = true);
      setPasswordStage(2);
      updateAccountPasswordGuidance();
      document.getElementById('kdsAccountNewPassword')?.focus();
      if (passwordStatus) passwordStatus.textContent = 'Первый этап завершён. Теперь задай новый пароль.';
    } catch (error) {
      if (passwordStatus) passwordStatus.textContent = error.message || 'Код не подтверждён.';
      passwordVerifyButton.disabled = false;
    }
  });
  if (accountPasswordForm) accountPasswordForm.addEventListener('submit', async event => {
    event.preventDefault();
    const password = document.getElementById('kdsAccountNewPassword')?.value || '';
    const confirmPassword = document.getElementById('kdsAccountNewPasswordConfirm')?.value || '';
    const currentPassword = currentPasswordInput?.value || '';
    const reauthNonce = String(passwordReauthNonceInput?.value || '').trim();
    const button = document.getElementById('kdsAccountPasswordSubmit');
    if (!passwordChangeChallengeId || !passwordCodeVerified) { if (passwordStatus) passwordStatus.textContent = 'Сначала подтверди восьмизначный код на почте или в Telegram.'; return; }
    try { validateKdsNewPassword(password, 'Новый пароль'); } catch (validationError) { if (passwordStatus) passwordStatus.textContent = validationError.message; return; }
    if (password !== confirmPassword) { if (passwordStatus) passwordStatus.textContent = 'Пароли не совпадают. Проверь оба поля.'; updateAccountPasswordGuidance(); return; }
    if (reauthNonce && !/^\d{8}$/.test(reauthNonce)) { if (passwordStatus) passwordStatus.textContent = 'Код подтверждения должен содержать 8 цифр.'; setPasswordStage(3); return; }
    if (button) button.disabled = true;
    if (passwordStatus) passwordStatus.textContent = 'Проверяем данные и сохраняем новый пароль…';
    try {
      const payload = { action: 'complete_password_change', challenge_id: passwordChangeChallengeId, password };
      if (currentPassword) payload.current_password = currentPassword;
      if (reauthNonce) payload.nonce = reauthNonce;
      await passwordNotificationsRequest(payload);
      accountPasswordForm.reset();
      if (passwordReauthStep) passwordReauthStep.hidden = true;
      accountPasswordForm.hidden = true;
      if (passwordCodeStep) passwordCodeStep.hidden = true;
      if (passwordSendButton) { passwordSendButton.hidden = false; passwordSendButton.disabled = false; passwordSendButton.textContent = 'Получить код'; }
      document.querySelectorAll('input[name="kdsPasswordChannel"]').forEach(input => { input.disabled = false; });
      passwordChangeSaved = true;
      const completedExtraStep = passwordReauthenticationRequested;
      passwordChangeChallengeId = null;
      passwordCodeVerified = true;
      passwordReauthenticationRequested = completedExtraStep;
      if (passwordStage3Button) passwordStage3Button.hidden = !completedExtraStep;
      setPasswordStage(2);
      refreshPasswordMethods();
      if (passwordStatus) passwordStatus.textContent = 'Все необходимые этапы пройдены. Пароль успешно изменён.';
    } catch (error) {
      if (error.code === 'PASSWORD_REAUTHENTICATION_REQUIRED' && !passwordReauthenticationRequested) {
        try {
          const { error: reauthError } = await client.auth.reauthenticate();
          if (reauthError) throw reauthError;
          passwordReauthenticationRequested = true;
          if (passwordStage3Button) passwordStage3Button.hidden = false;
          if (passwordReauthNonceInput) { passwordReauthNonceInput.value = ''; }
          setPasswordStage(3);
          passwordReauthNonceInput?.focus();
          if (passwordStatus) passwordStatus.textContent = 'Для дополнительной защиты нужно пройти ещё один шаг. Получи код и введи его ниже.';
        } catch (reauthError) {
          if (passwordStatus) passwordStatus.textContent = 'Не удалось отправить код дополнительного подтверждения. Попробуй позже.';
        }
      } else if (error.code === 'PASSWORD_CURRENT_REQUIRED') {
        if (passwordStatus) passwordStatus.textContent = 'Для этого аккаунта уже установлен пароль. Введи его в поле «Текущий пароль». Если пароль ещё не установлен, оставь поле пустым.';
        currentPasswordInput?.focus();
      } else if (error.code === 'PASSWORD_CURRENT_INVALID') {
        if (passwordStatus) passwordStatus.textContent = 'Текущий пароль указан неверно. Проверь его и повтори попытку.';
        currentPasswordInput?.focus();
      } else {
        if (passwordStatus) passwordStatus.textContent = error.message || 'Не удалось изменить пароль.';
      }
      if (['PASSWORD_UPDATE_FAILED', 'PASSWORD_CODE_REQUIRED', 'PASSWORD_CODE_EXPIRED'].includes(error.code || error.message)) {
        passwordChangeChallengeId = null;
        passwordCodeVerified = false;
        passwordChangeSaved = false;
        passwordReauthenticationRequested = false;
        if (passwordIdentityVerifiedNote) passwordIdentityVerifiedNote.hidden = true;
        if (passwordStage3Button) passwordStage3Button.hidden = true;
        setPasswordStage(1);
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
      showStatus(authEmailErrorMessage(error, 'Не удалось отправить ссылку восстановления. Попробуй позже или обратись в поддержку.'), true);
    } finally { resetButton.disabled = false; }
  });
  // Google Identity Services returns an ID token directly to this site. The
  // token is exchanged with Supabase Auth, so Google does not redirect through
  // the project's *.supabase.co OAuth callback URL.
  const KDS_GOOGLE_CLIENT_ID = '15101773147-9366loi2bki8spds39jhmqie5r7kmep3.apps.googleusercontent.com';
  let googleGsiLoadPromise = null;
  let googleGsiContainer = null;
  let googleGsiResizeObserver = null;
  let googleGsiLastRenderedWidth = 0;
  function loadGoogleIdentityServices() {
    if (window.google?.accounts?.id) return Promise.resolve();
    if (googleGsiLoadPromise) return googleGsiLoadPromise;
    googleGsiLoadPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-kds-google-gsi="1"]');
      const script = existing || document.createElement('script');
      const timeout = window.setTimeout(() => reject(new Error('Google не ответил. Проверь подключение и попробуй ещё раз.')), 12000);
      const done = () => {
        window.clearTimeout(timeout);
        if (window.google?.accounts?.id) resolve();
        else reject(new Error('Не удалось загрузить модуль Google.'));
      };
      script.addEventListener('load', done, { once: true });
      script.addEventListener('error', () => { window.clearTimeout(timeout); reject(new Error('Не удалось загрузить модуль Google.')); }, { once: true });
      if (!existing) {
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        script.dataset.kdsGoogleGsi = '1';
        document.head.appendChild(script);
      } else if (window.google?.accounts?.id) done();
    }).catch(error => { googleGsiLoadPromise = null; throw error; });
    return googleGsiLoadPromise;
  }
  function createGoogleNonce() {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const nonce = btoa(String.fromCharCode(...bytes));
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce)).then(hash => ({
      nonce,
      hashedNonce: Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
    }));
  }
  function clearGoogleGsiUi(restoreButton = true) {
    if (googleGsiResizeObserver) {
      googleGsiResizeObserver.disconnect();
      googleGsiResizeObserver = null;
    }
    googleGsiLastRenderedWidth = 0;
    if (googleGsiContainer) googleGsiContainer.remove();
    googleGsiContainer = null;
    if (googleButton) { googleButton.hidden = !restoreButton; googleButton.disabled = false; }
  }
  if (googleButton) googleButton.addEventListener('click', async () => {
    if (googleGsiContainer) return;
    googleButton.disabled = true;
    showStatus('Подготавливаем защищённый вход через Google…');
    try {
      if (!window.isSecureContext || !crypto?.subtle) throw new Error('Для безопасного входа открой kadzistore.com по HTTPS.');
      const [{ nonce, hashedNonce }] = await Promise.all([createGoogleNonce(), loadGoogleIdentityServices()]);
      googleGsiContainer = document.createElement('section');
      googleGsiContainer.id = 'kdsGoogleGsiContainer';
      googleGsiContainer.className = 'kds-google-auth-panel';
      googleGsiContainer.setAttribute('aria-label', 'Вход в KADZI STORE через Google');

      const panelHead = document.createElement('div');
      panelHead.className = 'kds-google-panel-head';
      const panelMark = document.createElement('div');
      panelMark.className = 'kds-google-panel-mark';
      panelMark.setAttribute('aria-hidden', 'true');
      panelMark.innerHTML = '<b>KD</b><i>S</i>';
      const panelCopy = document.createElement('div');
      panelCopy.className = 'kds-google-panel-copy';
      const panelEyebrow = document.createElement('div');
      panelEyebrow.className = 'kds-google-panel-eyebrow';
      panelEyebrow.textContent = 'KADZI ID · SECURE ACCESS';
      const panelTitle = document.createElement('div');
      panelTitle.className = 'kds-google-panel-title';
      panelTitle.textContent = 'Вход в KADZI STORE';
      const panelSubtitle = document.createElement('div');
      panelSubtitle.className = 'kds-google-panel-subtitle';
      panelSubtitle.textContent = 'Выбери аккаунт Google для безопасного входа';
      panelCopy.append(panelEyebrow, panelTitle, panelSubtitle);
      panelHead.append(panelMark, panelCopy);

      const googleButtonMount = document.createElement('div');
      googleButtonMount.className = 'kds-google-button-mount';
      const panelFooter = document.createElement('div');
      panelFooter.className = 'kds-google-panel-footer';
      const secureNote = document.createElement('div');
      secureNote.className = 'kds-google-secure-note';
      secureNote.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 19 6v5.3c0 4.3-2.8 7.4-7 9.2-4.2-1.8-7-4.9-7-9.2V6l7-2.5Z"/><path d="m9 12 2 2 4-4"/></svg><span>Защищённое подключение</span>';
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'kds-google-auth-cancel';
      cancel.innerHTML = '<span aria-hidden="true">←</span><span>Назад</span>';
      cancel.addEventListener('click', () => { clearGoogleGsiUi(); showStatus(''); });
      panelFooter.append(secureNote, cancel);
      googleGsiContainer.append(panelHead, googleButtonMount, panelFooter);
      googleButton.insertAdjacentElement('afterend', googleGsiContainer);
      googleButton.hidden = true;
      googleButton.disabled = false;
      showStatus('');
      window.google.accounts.id.initialize({
        client_id: KDS_GOOGLE_CLIENT_ID,
        callback: async response => {
          if (!response?.credential) {
            showStatus('Google не вернул токен входа. Попробуй ещё раз.', true);
            clearGoogleGsiUi();
            return;
          }
          const rendered = googleButtonMount.querySelector('iframe');
          if (rendered) rendered.style.pointerEvents = 'none';
          cancel.disabled = true;
          showStatus('Проверяем аккаунт Google…');
          try {
            const { data, error } = await client.auth.signInWithIdToken({
              provider: 'google',
              token: response.credential,
              nonce
            });
            if (error) throw error;
            const authenticatedSession = data?.session || (await client.auth.getSession()).data?.session;
            if (!authenticatedSession?.access_token) throw new Error('Google подтвердил вход, но авторизацию не удалось завершить. Попробуй ещё раз.');
            const readyProfile = await completeAuthenticatedState(authenticatedSession);
            if (readyProfile) location.reload();
            else if (window.__kdsWebAuthenticated === true && window.__kdsWebLegalAccepted === true) location.reload();
            else {
              const mfaIsVisible = document.getElementById('kdsMfaLoginStep')?.hidden === false;
              const usernameIsVisible = usernameStep?.hidden === false;
              clearGoogleGsiUi(!mfaIsVisible && !usernameIsVisible);
            }
          } catch (error) {
            clearGoogleGsiUi();
            showStatus(error.message || 'Не удалось войти через Google. Попробуй ещё раз или обратись в поддержку.', true);
          }
        },
        nonce: hashedNonce,
        ux_mode: 'popup',
        use_fedcm_for_prompt: true,
        auto_select: false
      });
      const renderGoogleButtonAtAvailableWidth = () => {
        if (!googleButtonMount.isConnected || !window.google?.accounts?.id) return;
        const measuredWidth = Math.floor(googleButtonMount.clientWidth || googleButtonMount.getBoundingClientRect().width || 0);
        if (measuredWidth < 120) return;
        // The GSI button width must be based on the mount's inner width, not
        // the viewport or the auth card's outer width. Keep a small safety gap.
        // The mount itself provides the rounded clipping and has no inner
        // padding, so render Google's iframe to the full available content width.
        const fittedWidth = Math.max(120, Math.min(400, measuredWidth));
        if (fittedWidth === googleGsiLastRenderedWidth) return;
        googleGsiLastRenderedWidth = fittedWidth;
        googleButtonMount.replaceChildren();
        window.google.accounts.id.renderButton(googleButtonMount, {
          type: 'standard', theme: 'filled_black', size: 'large', text: 'continue_with',
          shape: 'rectangular', logo_alignment: 'left', width: fittedWidth,
          locale: 'ru'
        });
      };
      // Wait until the panel has completed its first layout, then re-fit when
      // the card changes width (mobile rotation, browser resize, tablet/desktop).
      window.requestAnimationFrame(() => {
        if (!googleButtonMount.isConnected) return;
        renderGoogleButtonAtAvailableWidth();
        if (typeof ResizeObserver === 'function') {
          googleGsiResizeObserver = new ResizeObserver(renderGoogleButtonAtAvailableWidth);
          googleGsiResizeObserver.observe(googleButtonMount);
        }
      });
    } catch (error) {
      clearGoogleGsiUi();
      showStatus(error.message || 'Не удалось подготовить вход через Google.', true);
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
    if (!session?.access_token) {
      const requestedAuth = params.get('kdsAuth');
      if (requestedAuth === 'login') {
        setMode('login');
        showGate('Войди в аккаунт KADZI STORE через Google или email.');
      } else if (requestedAuth === 'register') {
        setMode('register');
        showGate('Создай аккаунт KADZI STORE на сайте.');
      }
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
      session = null; profile = null; accessEventRecordedUserId = '';
      window.__kdsAuthSession = null; window.__kdsAuthProfile = null;
      window.__kdsWebAuthenticated = false; window.__kdsWebLegalAccepted = false; window.__kdsWebIsAdmin = false; window.__kdsWebAdminReady = Promise.resolve(false);
      if (accountPasswordCard) accountPasswordCard.hidden = true;
      if (accountEmailCard) accountEmailCard.hidden = true;
      const mfaCard = document.getElementById('kdsAccountMfaCard'); if (mfaCard) mfaCard.hidden = true;
      const mfaStep = document.getElementById('kdsMfaLoginStep'); if (mfaStep) mfaStep.hidden = true;
      showApp(); addGuestLoginButton();
      return;
    }
    if (nextSession?.access_token) {
      session = nextSession;
      window.__kdsAuthSession = nextSession;
      refreshAccountEmailStatus();
    }
  });
})();
