import { createClient } from "npm:@supabase/supabase-js@2";
import * as webpush from "jsr:@negrel/webpush@0.5.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "https://yyqryyhrxnscvtyfcoqt.supabase.co";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") || "";
const EMAIL_FROM = Deno.env.get("KDS_EMAIL_FROM") || "";
const EMAIL_CODE_PEPPER = Deno.env.get("KDS_EMAIL_CODE_PEPPER") || "";
const VAPID_PUBLIC_KEY = Deno.env.get("KDS_VAPID_PUBLIC_KEY") || "";
const VAPID_PRIVATE_JWK = Deno.env.get("KDS_VAPID_PRIVATE_JWK") || "";
const VAPID_SUBJECT = Deno.env.get("KDS_VAPID_SUBJECT") || "mailto:support@kadzistore.com";
const SITE_ORIGINS = new Set(["https://kadzistore.com", "https://www.kadzistore.com", "https://bykadzistore.github.io", "https://yyqryyhrxnscvtyfcoqt.supabase.co"]);

const testPushLastSentAt = new Map<string, number>();

const supabase = SERVICE_ROLE_KEY ? createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
}) : null;

function cors(req: Request) {
  const origin = req.headers.get("origin") || "";
  const allowed = SITE_ORIGINS.has(origin);
  return {
    "Access-Control-Allow-Origin": allowed ? origin : "https://kadzistore.com",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "authorization,content-type,apikey,x-telegram-init-data",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}
function json(req: Request, data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...cors(req),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    },
  });
}
function byteaHex(bytes: Uint8Array) {
  return "\\x" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function base64Url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function constantEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}
async function sha256(text: string) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}
async function hmac(keyBytes: Uint8Array, message: string) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}
async function verifyTelegramInitData(initData: string) {
  if (!BOT_TOKEN) throw new Error("TELEGRAM_NOT_CONFIGURED");
  if (!initData || initData.length > 8192) throw new Error("TELEGRAM_INIT_DATA_INVALID");
  const params = new URLSearchParams(initData);
  const hash = params.get("hash") || "";
  const authDate = Number(params.get("auth_date"));
  const rawUser = params.get("user") || "";
  const now = Math.floor(Date.now() / 1000);
  if (!hash || !rawUser || !Number.isSafeInteger(authDate) || authDate > now + 60 || now - authDate > 3600) {
    throw new Error("TELEGRAM_INIT_DATA_INVALID");
  }
  const pairs: string[] = [];
  for (const [key, value] of params.entries()) if (key !== "hash") pairs.push(key + "=" + value);
  pairs.sort();
  const secret = await hmac(new TextEncoder().encode("WebAppData"), BOT_TOKEN);
  const calculated = [...await hmac(secret, pairs.join("\n"))].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (!constantEqual(calculated, hash.toLowerCase())) throw new Error("TELEGRAM_SIGNATURE_INVALID");
  let user: any;
  try { user = JSON.parse(rawUser); } catch { throw new Error("TELEGRAM_USER_INVALID"); }
  const telegramId = Number(user?.id);
  if (!Number.isSafeInteger(telegramId) || telegramId <= 0) throw new Error("TELEGRAM_USER_INVALID");
  return {
    telegramId,
    username: String(user.username || "").slice(0, 64) || null,
    firstName: String(user.first_name || "").slice(0, 128) || null,
    startParam: String(params.get("start_param") || ""),
  };
}
function clientIp(req: Request) {
  const value = (req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
  return value.slice(0, 64) || null;
}

async function verifiedWebsiteTotp(accessToken: string, authUserId: string) {
  const [claimsResult, factorsResult] = await Promise.all([
    supabase!.auth.getClaims(accessToken),
    supabase!.auth.admin.mfa.listFactors({ userId: authUserId }),
  ]);
  if (factorsResult.error) throw factorsResult.error;
  const hasVerifiedTotp = (factorsResult.data?.factors || []).some((factor: any) =>
    factor.factor_type === "totp" && factor.status === "verified"
  );
  if (!hasVerifiedTotp) return true;
  return !claimsResult.error && claimsResult.data?.claims?.aal === "aal2";
}

async function getAuthenticatedKdsUser(req: Request, requireMfa = false) {
  const authorization = req.headers.get("authorization") || "";
  const token = /^Bearer\s+(.+)$/i.exec(authorization)?.[1]?.trim() || "";
  if (!token || !supabase) throw new Error("AUTH_REQUIRED");
  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !authData?.user) throw new Error("AUTH_REQUIRED");
  if (requireMfa && !(await verifiedWebsiteTotp(token, authData.user.id))) throw new Error("MFA_REQUIRED");
  const { data: user, error } = await supabase.from("kds_users")
    .select("id,auth_user_id,telegram_user_id,platform_username,first_name")
    .eq("auth_user_id", authData.user.id).maybeSingle();
  if (error) throw error;
  if (!user) throw new Error("KDS_PROFILE_NOT_FOUND");
  if (!user.platform_username) throw new Error("PLATFORM_USERNAME_REQUIRED");
  return { user, authUser: authData.user, accessToken: token };
}
async function requireTmaUser(req: Request) {
  if (!supabase) throw new Error("SERVER_CONFIGURATION_MISSING");
  const telegram = await verifyTelegramInitData(req.headers.get("x-telegram-init-data") || "");
  const { data: user, error } = await supabase.from("kds_users")
    .select("id,telegram_user_id,platform_username")
    .eq("telegram_user_id", telegram.telegramId).maybeSingle();
  if (error) throw error;
  if (!user) throw new Error("KDS_ACCOUNT_REQUIRED");
  return { user, telegram };
}
async function getStatus(user: any) {
  const [privateStatus, settings] = await Promise.all([
    supabase!.rpc("kds_notification_get_private_status", { p_user_id: user.id }),
    supabase!.from("kds_notification_settings").select("*").eq("user_id", user.id).maybeSingle(),
  ]);
  if (privateStatus.error) throw privateStatus.error;
  if (settings.error) throw settings.error;
  const privateData = privateStatus.data || {};
  const contact = privateData.contact || null;
  return {
    email: contact ? { address: contact.email, verified: Boolean(contact.verified_at) } : null,
    telegram: { linked: Boolean(user.telegram_user_id), telegram_user_id: user.telegram_user_id || null },
    browser_push: privateData.push_active === true,
    settings: settings.data || {
      payment_confirmation: true, order_status: true, order_fulfilled: true, announcements: true,
      marketplace_price_offers: true, marketplace_price_alerts: true,
      email_notifications_enabled: false, telegram_notifications_enabled: false,
      browser_push_enabled: false, sound_notifications_enabled: true,
    },
  };
}
async function createTelegramLink(user: any, req: Request) {
  if (user.telegram_user_id) throw new Error("TELEGRAM_ALREADY_LINKED");
  const random = crypto.getRandomValues(new Uint8Array(32));
  const token = base64Url(random);
  const tokenHash = byteaHex(await sha256(token));
  const { error } = await supabase!.rpc("kds_notification_create_telegram_link", {
    p_user_id: user.id,
    p_token_hash: tokenHash,
    p_expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    p_request_ip: clientIp(req),
    p_user_agent: (req.headers.get("user-agent") || "").slice(0, 500) || null,
  });
  if (error) throw error;
  return {
    success: true,
    expires_in: 600,
    url: "https://t.me/kadzistore_bot?start=link_" + token,
  };
}

function maskPasswordEmail(value: string) {
  const [name, domain] = String(value || "").split("@");
  if (!name || !domain) return "почту аккаунта";
  return (name.length <= 2 ? name[0] + "*" : name.slice(0, 2) + "***") + "@" + domain;
}
async function passwordChangeCodeHash(userId: string, challengeId: string, channel: string, code: string) {
  const keyMaterial = new TextEncoder().encode(SERVICE_ROLE_KEY || BOT_TOKEN);
  const message = ["KDS_PASSWORD_CHANGE_V1", userId, challengeId, channel, code].join("|");
  return byteaHex(await hmac(keyMaterial, message));
}
async function startPasswordChangeCode(user: any, authUser: any, body: any) {
  const channel = String(body.channel || "");
  if (channel !== "email" && channel !== "telegram") throw new Error("PASSWORD_CHANNEL_INVALID");
  let destination = "";
  let chatId = 0;
  if (channel === "email") {
    const email = String(authUser.email || "").trim().toLowerCase();
    if (!email || !authUser.email_confirmed_at) throw new Error("ACCOUNT_EMAIL_NOT_VERIFIED");
    if (!RESEND_API_KEY || !EMAIL_FROM) throw new Error("EMAIL_DELIVERY_NOT_CONFIGURED");
    destination = maskPasswordEmail(email);
  } else {
    const telegramId = Number(user.telegram_user_id || 0);
    if (!Number.isSafeInteger(telegramId) || telegramId <= 0) throw new Error("TELEGRAM_NOT_LINKED");
    if (!BOT_TOKEN) throw new Error("TELEGRAM_NOT_CONFIGURED");
    const { data: subscriber, error: subscriberError } = await supabase!.from("kds_bot_subscribers")
      .select("chat_id").eq("telegram_user_id", telegramId).eq("is_active", true).maybeSingle();
    if (subscriberError) throw subscriberError;
    chatId = Number(subscriber?.chat_id || telegramId);
    destination = "привязанный Telegram";
  }

  const now = Date.now();
  const recentPasswordChange = await supabase!.from("kds_password_change_challenges")
    .select("completed_at")
    .eq("user_id", user.id)
    .not("completed_at", "is", null)
    .gte("completed_at", new Date(now - 24 * 60 * 60_000).toISOString())
    .order("completed_at", { ascending: false }).limit(1).maybeSingle();
  if (recentPasswordChange.error) throw recentPasswordChange.error;
  if (recentPasswordChange.data) throw new Error("PASSWORD_CHANGE_DAILY_LIMIT");

  const challengeId = crypto.randomUUID();
  const digits = String(crypto.getRandomValues(new Uint32Array(1))[0] % 100_000_000).padStart(8, "0");
  const expiresAt = new Date(now + 5 * 60_000).toISOString();
  const codeHash = await passwordChangeCodeHash(String(user.id), challengeId, channel, digits);
  const { data: reservation, error: reservationError } = await supabase!.rpc("kds_password_change_reserve_challenge", {
    p_user_id: user.id,
    p_channel: channel,
    p_challenge_id: challengeId,
    p_code_hash: codeHash,
    p_expires_at: expiresAt,
    p_destination_masked: destination,
  });
  if (reservationError) throw reservationError;
  if (reservation === "DAILY_LIMIT") throw new Error("PASSWORD_CODE_DAILY_LIMIT");
  if (reservation === "MINUTE_LIMIT") throw new Error("PASSWORD_CODE_RATE_LIMITED");
  if (reservation !== "OK") throw new Error("PASSWORD_CODE_RESERVATION_FAILED");

  try {
    if (channel === "email") {
      const email = String(authUser.email).trim().toLowerCase();
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { "Authorization": "Bearer " + RESEND_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: EMAIL_FROM,
          to: [email],
          subject: "Код подтверждения для смены пароля · KADZI STORE",
          text: "Код подтверждения: " + digits + "\n\nОн действует 5 минут. Никому не сообщай этот код. Если ты не запрашивал смену пароля, просто проигнорируй письмо.",
          html: "<div style='font-family:Arial,sans-serif;background:#101219;color:#f5f6fa;padding:24px;border-radius:18px'><b style='letter-spacing:2px'>KADZI STORE</b><h2 style='margin:20px 0 8px'>Подтверждение смены пароля</h2><p style='color:#b8c0cd'>Введи одноразовый код на сайте KADZI STORE.</p><div style='font-size:34px;font-weight:900;letter-spacing:9px;padding:16px;background:#1b202b;border:1px solid #ffffff22;border-radius:13px;text-align:center'>" + digits + "</div><p style='color:#9099a8;font-size:12px'>Код действует 5 минут. Никому не сообщай его.</p></div>",
        }),
      });
      if (!response.ok) {
        console.warn("KDS_PASSWORD_EMAIL_SEND_FAILED", response.status);
        throw new Error("PASSWORD_CODE_DELIVERY_FAILED");
      }
    } else {
      const response = await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/sendMessage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: "🔐 KADZI STORE\n\n<b>Код подтверждения смены пароля</b>\n\n<code>" + digits + "</code>\n\nКод действует 5 минут. Никому не пересылай его. Если ты не запрашивал смену пароля, проигнорируй это сообщение.",
          parse_mode: "HTML",
          disable_web_page_preview: true,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result?.ok !== true) {
        console.warn("KDS_PASSWORD_TELEGRAM_SEND_FAILED", response.status, result?.description || "");
        throw new Error("PASSWORD_CODE_DELIVERY_FAILED");
      }
    }
  } catch (error) {
    await supabase!.from("kds_password_change_challenges").update({ consumed_at: new Date().toISOString() }).eq("id", challengeId);
    throw error;
  }
  return { success: true, challenge_id: challengeId, channel, destination, expires_in: 300 };
}
async function verifyPasswordChangeCode(user: any, body: any) {
  const challengeId = String(body.challenge_id || "");
  const digits = String(body.code || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(challengeId) || !/^\d{8}$/.test(digits)) throw new Error("PASSWORD_CODE_INVALID");
  const { data: challenge, error } = await supabase!.from("kds_password_change_challenges")
    .select("id,channel,code_hash,attempts,expires_at,verified_at,consumed_at")
    .eq("id", challengeId).eq("user_id", user.id).maybeSingle();
  if (error) throw error;
  if (!challenge || challenge.consumed_at || new Date(challenge.expires_at).getTime() <= Date.now()) throw new Error("PASSWORD_CODE_EXPIRED");
  if (challenge.verified_at) return { success: true, verified: true };
  if (Number(challenge.attempts || 0) >= 5) throw new Error("PASSWORD_CODE_ATTEMPTS_EXCEEDED");
  const expected = String(challenge.code_hash || "").toLowerCase();
  const supplied = (await passwordChangeCodeHash(String(user.id), challengeId, challenge.channel, digits)).toLowerCase();
  if (!constantEqual(expected, supplied)) {
    await supabase!.from("kds_password_change_challenges")
      .update({ attempts: Number(challenge.attempts || 0) + 1 })
      .eq("id", challengeId).eq("user_id", user.id).is("verified_at", null).is("consumed_at", null);
    throw new Error("PASSWORD_CODE_INVALID");
  }
  const verifiedAt = new Date().toISOString();
  const { data: updated, error: updateError } = await supabase!.from("kds_password_change_challenges")
    .update({ verified_at: verifiedAt })
    .eq("id", challengeId).eq("user_id", user.id)
    .is("verified_at", null).is("consumed_at", null)
    .gt("expires_at", verifiedAt).select("id").maybeSingle();
  if (updateError) throw updateError;
  if (!updated) throw new Error("PASSWORD_CODE_EXPIRED");
  return { success: true, verified: true };
}
async function completePasswordChange(user: any, authUser: any, body: any, authContext: any) {
  const challengeId = String(body.challenge_id || "");
  const password = String(body.password || "");
  const currentPassword = String(body.current_password || "");
  const nonce = String(body.nonce || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(challengeId)) throw new Error("PASSWORD_CODE_EXPIRED");
  if (
    password.length < 8 || password.length > 128 ||
    !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) ||
    !/[!@#$%^&*()_+\-=\[\]{};':"\\|<>?,./`~]/.test(password)
  ) throw new Error("PASSWORD_INVALID");
  if (nonce && !/^\d{8}$/.test(nonce)) throw new Error("PASSWORD_INVALID");

  const accessToken = String(authContext?.accessToken || "");
  const apiKey = String(authContext?.apiKey || "");
  if (!accessToken || !apiKey) throw new Error("AUTH_REQUIRED");

  const restoreChallenge = async () => {
    const { error } = await supabase!.from("kds_password_change_challenges")
      .update({ consumed_at: null, completed_at: null })
      .eq("id", challengeId).eq("user_id", user.id).eq("consumed_at", now);
    if (error) console.error("KDS_PASSWORD_CHALLENGE_RESTORE_FAILED", error.message);
  };

  const now = new Date().toISOString();
  const recentPasswordChange = await supabase!.from("kds_password_change_challenges")
    .select("completed_at")
    .eq("user_id", user.id)
    .not("completed_at", "is", null)
    .gte("completed_at", new Date(Date.now() - 24 * 60 * 60_000).toISOString())
    .order("completed_at", { ascending: false }).limit(1).maybeSingle();
  if (recentPasswordChange.error) throw recentPasswordChange.error;
  if (recentPasswordChange.data) throw new Error("PASSWORD_CHANGE_DAILY_LIMIT");

  const { data: consumed, error: consumeError } = await supabase!.from("kds_password_change_challenges")
    .update({ consumed_at: now, completed_at: now })
    .eq("id", challengeId).eq("user_id", user.id)
    .not("verified_at", "is", null).is("consumed_at", null)
    .gt("expires_at", now).select("id").maybeSingle();
  if (consumeError) throw consumeError;
  if (!consumed) throw new Error("PASSWORD_CODE_REQUIRED");

  // Use the Auth user endpoint with the caller's JWT. Never use admin.updateUserById:
  // user-scoped updates enforce Supabase's current-password and reauthentication settings.
  const attributes: Record<string, string> = { password };
  if (currentPassword) attributes.current_password = currentPassword;
  if (nonce) attributes.nonce = nonce;
  let response: Response;
  try {
    response = await fetch(SUPABASE_URL + "/auth/v1/user", {
      method: "PUT",
      headers: {
        "apikey": apiKey,
        "Authorization": "Bearer " + accessToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(attributes),
    });
  } catch {
    await restoreChallenge();
    throw new Error("PASSWORD_UPDATE_FAILED");
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errorCode = String(result?.code || result?.error_code || "");
    const errorMessage = String(result?.msg || result?.message || result?.error_description || "");
    const detail = (errorCode + " " + errorMessage).toLowerCase();
    const retryableErrors: Record<string, string> = {
      reauthentication_needed: "PASSWORD_REAUTHENTICATION_REQUIRED",
      current_password_required: "PASSWORD_CURRENT_REQUIRED",
      current_password_mismatch: "PASSWORD_CURRENT_INVALID",
      weak_password: "PASSWORD_INVALID",
      same_password: "PASSWORD_INVALID",
    };
    let mappedError = retryableErrors[errorCode] || "";
    if (!mappedError && /reauthentication/.test(detail)) mappedError = "PASSWORD_REAUTHENTICATION_REQUIRED";
    if (!mappedError && /current password required/.test(detail)) mappedError = "PASSWORD_CURRENT_REQUIRED";
    if (!mappedError && /current password.*(incorrect|mismatch|invalid)/.test(detail)) mappedError = "PASSWORD_CURRENT_INVALID";
    if (!mappedError && /weak password|password.*(too short|does not meet|not strong)/.test(detail)) mappedError = "PASSWORD_INVALID";

    if (mappedError) {
      // Let the user correct the current password or submit the Supabase nonce
      // without having to request a second KADZI confirmation code.
      await restoreChallenge();
      throw new Error(mappedError);
    }
    if (response.status === 401) throw new Error("AUTH_REQUIRED");
    console.error("KDS_PASSWORD_UPDATE_FAILED", response.status, errorCode || "AUTH_ERROR");
    throw new Error("PASSWORD_UPDATE_FAILED");
  }
  if (user.telegram_user_id && BOT_TOKEN) {
    const alert = "🔐 <b>KADZI STORE · Пароль изменён</b>\n\nПароль аккаунта успешно изменён.\n🕒 " +
      new Date().toLocaleString("ru-RU", { timeZone: "Europe/Moscow" }) + " (МСК)\n\nЕсли это были не вы, немедленно обратитесь в поддержку @ByKadzi.";
    try { await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/sendMessage", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({chat_id:Number(user.telegram_user_id),text:alert,parse_mode:"HTML",disable_web_page_preview:true}) }); }
    catch (error) { console.warn("KDS_PASSWORD_CHANGE_ALERT_FAILED",String(error).slice(0,160)); }
  }
  return { success: true, password_updated: true };
}

async function confirmTelegramLink(req: Request) {
  const telegram = await verifyTelegramInitData(req.headers.get("x-telegram-init-data") || "");
  if (!telegram.startParam.startsWith("link_")) throw new Error("TELEGRAM_LINK_TOKEN_MISSING");
  const token = telegram.startParam.slice(5);
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) throw new Error("TELEGRAM_LINK_TOKEN_INVALID");
  const tokenHash = byteaHex(await sha256(token));
  const { data, error } = await supabase!.rpc("kds_consume_telegram_link", {
    p_token_hash: tokenHash,
    p_telegram_user_id: telegram.telegramId,
    p_telegram_username: telegram.username,
    p_telegram_first_name: telegram.firstName,
  });
  if (error) throw error;
  return { success: true, linked: true, telegram_user_id: telegram.telegramId, result: data };
}
async function sendEmailCode(user: any, body: any) {
  const { data: currentStatus, error: currentStatusError } = await supabase!.rpc("kds_notification_get_private_status", { p_user_id: user.id });
  if (currentStatusError) throw currentStatusError;
  if (currentStatus?.contact?.verified_at) throw new Error("EMAIL_ALREADY_VERIFIED");
  const email = String(body.email || "").trim().toLowerCase();
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("INVALID_EMAIL");
  if (!RESEND_API_KEY || !EMAIL_FROM || !EMAIL_CODE_PEPPER) throw new Error("EMAIL_DELIVERY_NOT_CONFIGURED");
  const digits = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
  const hash = byteaHex(await sha256(user.id + "|" + email + "|" + digits + "|" + EMAIL_CODE_PEPPER));
  const { error: saveError } = await supabase!.rpc("kds_notification_store_email_code", {
    p_user_id: user.id,
    p_email: email,
    p_code_hash: hash,
    p_expires_at: new Date(Date.now() + 60 * 1000).toISOString(),
  });
  if (saveError) throw saveError;
  const emailResponse = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": "Bearer " + RESEND_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: EMAIL_FROM,
      to: [email],
      subject: "Код подтверждения KADZI STORE",
      text: "Код подтверждения email: " + digits + "\n\nКод действует 60 секунд. Никому не сообщай его.",
      html: "<div style='font-family:Arial,sans-serif;background:#101219;color:#f5f6fa;padding:24px;border-radius:16px'><b style='letter-spacing:2px'>KADZI STORE</b><h2 style='margin:20px 0 8px'>Подтверждение email</h2><p style='color:#b8c0cd'>Введи этот код в настройках уведомлений.</p><div style='font-size:32px;font-weight:800;letter-spacing:8px;padding:16px;background:#1b202b;border-radius:12px;text-align:center'>" + digits + "</div><p style='color:#9099a8;font-size:12px'>Код действует 60 секунд. Никому не сообщай его.</p></div>",
    }),
  });
  const emailResult = await emailResponse.json().catch(() => ({}));
  if (!emailResponse.ok) {
    console.error("KDS_RESEND_SEND_FAILED", emailResponse.status, JSON.stringify(emailResult).slice(0, 300));
    throw new Error("EMAIL_SEND_FAILED");
  }
  return { success: true, expires_in: 60, masked_email: email.replace(/^(.{1,2})[^@]*/, "$1***") };
}
async function verifyEmailCode(user: any, body: any) {
  const { data: currentStatus, error: currentStatusError } = await supabase!.rpc("kds_notification_get_private_status", { p_user_id: user.id });
  if (currentStatusError) throw currentStatusError;
  if (currentStatus?.contact?.verified_at) throw new Error("EMAIL_ALREADY_VERIFIED");
  const code = String(body.code || "").trim();
  if (!/^\d{6}$/.test(code)) throw new Error("INVALID_EMAIL_CODE");
  if (!EMAIL_CODE_PEPPER) throw new Error("EMAIL_DELIVERY_NOT_CONFIGURED");
  const { data: row, error } = await supabase!.rpc("kds_notification_get_email_code", { p_user_id: user.id });
  if (error) throw error;
  if (!row || !row.verification_code_hash || !row.verification_expires_at ||
      new Date(row.verification_expires_at).getTime() <= Date.now()) {
    throw new Error("EMAIL_CODE_EXPIRED");
  }
  if (Number(row.verification_attempts || 0) >= 5) throw new Error("EMAIL_CODE_ATTEMPTS_EXCEEDED");
  const hash = byteaHex(await sha256(user.id + "|" + row.email + "|" + code + "|" + EMAIL_CODE_PEPPER));
  if (!constantEqual(hash.toLowerCase(), String(row.verification_code_hash).toLowerCase())) {
    const { data: attempts, error: attemptError } = await supabase!.rpc("kds_notification_fail_email_code", { p_user_id: user.id });
    if (attemptError) throw attemptError;
    throw new Error(Number(attempts) >= 5 ? "EMAIL_CODE_ATTEMPTS_EXCEEDED" : "EMAIL_CODE_INVALID");
  }
  const { data: verifiedEmail, error: verifyError } = await supabase!.rpc("kds_notification_verify_email", { p_user_id: user.id });
  if (verifyError) throw verifyError;
  const { error: prefError } = await supabase!.from("kds_notification_settings").upsert({
    user_id: user.id, email_notifications_enabled: true, updated_at: new Date().toISOString(),
  }, { onConflict: "user_id" });
  if (prefError) throw prefError;
  return { success: true, email: verifiedEmail, verified: true };
}
async function updatePreferences(user: any, body: any) {
  const allowed = ["payment_confirmation", "order_status", "order_fulfilled", "announcements", "marketplace_price_offers", "marketplace_price_alerts", "sound_notifications_enabled", "sound_payment_enabled", "sound_chat_enabled"];
  const payload: Record<string, unknown> = { user_id: user.id, updated_at: new Date().toISOString() };
  for (const key of allowed) {
    if (body[key] !== undefined) {
      if (typeof body[key] !== "boolean") throw new Error("INVALID_NOTIFICATION_SETTINGS");
      payload[key] = body[key];
    }
  }
  if (body.sound_volume !== undefined) {
    const volume = Number(body.sound_volume);
    if (!Number.isInteger(volume) || volume < 0 || volume > 100) throw new Error("INVALID_NOTIFICATION_SETTINGS");
    payload.sound_volume = volume;
  }
  if (body.email_notifications_enabled !== undefined) {
    if (typeof body.email_notifications_enabled !== "boolean") throw new Error("INVALID_NOTIFICATION_SETTINGS");
    if (body.email_notifications_enabled) {
      const { data, error } = await supabase!.rpc("kds_notification_get_private_status", { p_user_id: user.id });
      if (error) throw error;
      if (!data?.contact?.verified_at) throw new Error("EMAIL_NOT_VERIFIED");
    }
    payload.email_notifications_enabled = body.email_notifications_enabled;
  }
  if (body.telegram_notifications_enabled !== undefined) {
    if (typeof body.telegram_notifications_enabled !== "boolean") throw new Error("INVALID_NOTIFICATION_SETTINGS");
    if (body.telegram_notifications_enabled && !user.telegram_user_id) throw new Error("TELEGRAM_NOT_LINKED");
    payload.telegram_notifications_enabled = body.telegram_notifications_enabled;
  }
  if (body.browser_push_enabled !== undefined) {
    if (typeof body.browser_push_enabled !== "boolean") throw new Error("INVALID_NOTIFICATION_SETTINGS");
    if (body.browser_push_enabled) {
      const { data, error } = await supabase!.rpc("kds_notification_get_private_status", { p_user_id: user.id });
      if (error) throw error;
      if (data?.push_active !== true) throw new Error("BROWSER_PUSH_NOT_SUBSCRIBED");
    }
    payload.browser_push_enabled = body.browser_push_enabled;
  }
  const { data, error } = await supabase!.from("kds_notification_settings")
    .upsert(payload, { onConflict: "user_id" }).select("*").single();
  if (error) throw error;
  return { success: true, settings: data };
}
async function savePushSubscription(user: any, body: any, req: Request) {
  const sub = body.subscription || {};
  const endpoint = String(sub.endpoint || "");
  const p256dh = String(sub.keys?.p256dh || "");
  const auth = String(sub.keys?.auth || "");
  if (!/^https:\/\//i.test(endpoint) || endpoint.length > 3000 || p256dh.length > 500 || auth.length > 500 || !p256dh || !auth) {
    throw new Error("INVALID_PUSH_SUBSCRIPTION");
  }
  const expiration = sub.expirationTime ? new Date(Number(sub.expirationTime)).toISOString() : null;
  const { error } = await supabase!.rpc("kds_notification_save_push", {
    p_user_id: user.id, p_endpoint: endpoint, p_p256dh: p256dh,
    p_auth_secret: auth, p_expiration_time: expiration,
    p_user_agent: (req.headers.get("user-agent") || "").slice(0, 500) || null,
  });
  if (error) throw error;
  const { error: prefError } = await supabase!.from("kds_notification_settings").upsert({
    user_id: user.id, browser_push_enabled: true, updated_at: new Date().toISOString(),
  }, { onConflict: "user_id" });
  if (prefError) throw prefError;
  return { success: true };
}
async function removePushSubscription(user: any, body: any) {
  const endpoint = String(body.endpoint || "");
  if (!endpoint || endpoint.length > 3000) throw new Error("INVALID_PUSH_ENDPOINT");
  const { data: stillActive, error } = await supabase!.rpc("kds_notification_remove_push", {
    p_user_id: user.id, p_endpoint: endpoint,
  });
  if (error) throw error;
  if (stillActive !== true) {
    const { error: prefError } = await supabase!.from("kds_notification_settings").upsert({
      user_id: user.id, browser_push_enabled: false, updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    if (prefError) throw prefError;
  }
  return { success: true };
}

function notificationPreferenceEnabled(prefs: any, key: string) {
  const map: Record<string, string> = {
    payment_confirmation: "payment_confirmation",
    order_status: "order_status",
    order_fulfilled: "order_fulfilled",
    announcements: "announcements",
    marketplace_chat: "order_status",
    marketplace_price_offers: "marketplace_price_offers",
    marketplace_price_alerts: "marketplace_price_alerts",
  };
  const field = map[key] || "order_status";
  return prefs?.[field] !== false;
}
async function sendExternalNotification(userId: string, body: any) {
  const preferenceKey = String(body.preference_key || "order_status");
  const title = String(body.title || "Уведомление KADZI STORE").slice(0, 180);
  const message = String(body.body || "").slice(0, 3500);
  const { data: user, error: userError } = await supabase!.from("kds_users")
    .select("telegram_user_id").eq("id", userId).maybeSingle();
  if (userError) throw userError;
  if (!user) throw new Error("KDS_PROFILE_NOT_FOUND");
  const { data: prefs, error: prefsError } = await supabase!.from("kds_notification_settings")
    .select("*").eq("user_id", userId).maybeSingle();
  if (prefsError) throw prefsError;
  const settings = prefs || {};
  if (!notificationPreferenceEnabled(settings, preferenceKey)) return { skipped: true, reason: "CATEGORY_DISABLED" };
  const result: Record<string, boolean> = { email: false, telegram: false, browser_push: false };

  const emailEligible = ["payment_confirmation", "order_fulfilled"].includes(preferenceKey);
  if (body.skip_email !== true && emailEligible && settings.email_notifications_enabled === true && RESEND_API_KEY && EMAIL_FROM) {
    const { data: privateData, error: privateError } = await supabase!.rpc("kds_notification_get_private_status", { p_user_id: userId });
    if (privateError) throw privateError;
    const email = privateData?.contact?.verified_at ? String(privateData.contact.email || "") : "";
    if (email) {
      const emailResponse = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { "Authorization": "Bearer " + RESEND_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: EMAIL_FROM, to: [email], subject: title,
          text: message + "\n\nKADZI STORE · " + new URL("https://kadzistore.com").host,
          html: "<div style='font-family:Arial,sans-serif;background:#101219;color:#f5f6fa;padding:24px;border-radius:16px'><b>KADZI STORE</b><h2>" +
            title.replace(/[&<>"]/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;" }[c]!)) +
            "</h2><p style='color:#c3cad5;white-space:pre-line'>" +
            message.replace(/[&<>"]/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;" }[c]!)) +
            "</p><a href='https://kadzistore.com/' style='color:#65e6aa'>Открыть KADZI STORE</a></div>",
        }),
      });
      result.email = emailResponse.ok;
      if (!emailResponse.ok) console.warn("KDS_NOTIFICATION_EMAIL_FAILED", emailResponse.status, (await emailResponse.text().catch(() => "")).slice(0, 240));
    }
  }

  if (settings.browser_push_enabled === true && VAPID_PUBLIC_KEY && VAPID_PRIVATE_JWK) {
    const { data: subscriptions, error: subscriptionsError } = await supabase!.rpc("kds_notification_get_push_subscriptions", { p_user_id: userId });
    if (subscriptionsError) throw subscriptionsError;
    if (Array.isArray(subscriptions) && subscriptions.length) {
      let parsedVapidJwk: any;
  try {
    parsedVapidJwk = JSON.parse(VAPID_PRIVATE_JWK);
  } catch {
    console.error("KDS_VAPID_DIAG", { stage: "parse", ok: false, secretLength: VAPID_PRIVATE_JWK.length });
    throw new Error("VAPID_PRIVATE_JWK_INVALID_JSON");
  }
  const vapidShape = {
    object: Boolean(parsedVapidJwk && typeof parsedVapidJwk === "object" && !Array.isArray(parsedVapidJwk)),
    ktyEC: parsedVapidJwk?.kty === "EC",
    curveP256: parsedVapidJwk?.crv === "P-256",
    x: typeof parsedVapidJwk?.x === "string",
    y: typeof parsedVapidJwk?.y === "string",
    d: typeof parsedVapidJwk?.d === "string",
    publicKeyPresent: Boolean(VAPID_PUBLIC_KEY),
    publicKeyLength: VAPID_PUBLIC_KEY.length,
  };
  console.info("KDS_VAPID_DIAG", vapidShape);
  if (!vapidShape.object || !vapidShape.ktyEC || !vapidShape.curveP256 || !vapidShape.x || !vapidShape.y || !vapidShape.d) {
    throw new Error("VAPID_PRIVATE_JWK_FORMAT_INVALID");
  }
  const vapidKeys = await webpush.importVapidKeys({
    privateKey: parsedVapidJwk,
    publicKey: {
      kty: "EC",
      crv: "P-256",
      x: parsedVapidJwk.x,
      y: parsedVapidJwk.y,
    },
  });
      const server = await webpush.ApplicationServer.new({ contactInformation: VAPID_SUBJECT, vapidKeys });
      const payload = JSON.stringify({ title, body: message.slice(0, 240), url: "/" });
      let vapidMismatchDetected = false;
  const outcomes = await Promise.all(subscriptions.map(async (subscription: any) => {
        try {
          await server.subscribe({
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          }).pushTextMessage(payload, { ttl: 3600, urgency: webpush.Urgency.High });
          return true;
        } catch (error) {
          const gone = typeof (error as any)?.isGone === "function" && (error as any).isGone();
          if (gone) {
            await supabase!.rpc("kds_notification_remove_push", { p_user_id: userId, p_endpoint: subscription.endpoint });
          }
          console.warn("KDS_NOTIFICATION_PUSH_FAILED", String(error).slice(0, 240));
          return false;
        }
      }));
      result.browser_push = outcomes.some(Boolean);
    }
  }
  // Telegram is the fallback channel: send it only when no browser Push was delivered.
  if ((result.browser_push !== true || preferenceKey === "marketplace_price_offers" || preferenceKey === "marketplace_price_alerts") && body.skip_telegram !== true && settings.telegram_notifications_enabled === true && Number(user.telegram_user_id) > 0 && BOT_TOKEN) {
    const { data: subscriber, error: subscriberError } = await supabase!.from("kds_bot_subscribers")
      .select("chat_id").eq("telegram_user_id", user.telegram_user_id).eq("is_active", true).maybeSingle();
    if (subscriberError) throw subscriberError;
    const chatId = subscriber?.chat_id || user.telegram_user_id;
    const response = await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/sendMessage", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: "🔔 KADZI STORE\n" + title + "\n\n" + message }),
    });
    result.telegram = response.ok;
    if (!response.ok) console.warn("KDS_NOTIFICATION_TELEGRAM_FAILED", response.status, (await response.text().catch(() => "")).slice(0, 240));
  }

  return { sent: result };
}
async function sendTestPush(user: any) {
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_JWK) throw new Error("PUSH_NOT_CONFIGURED");

  const { data: settings, error: settingsError } = await supabase!.from("kds_notification_settings")
    .select("browser_push_enabled").eq("user_id", user.id).maybeSingle();
  if (settingsError) throw settingsError;
  if (settings?.browser_push_enabled !== true) throw new Error("BROWSER_PUSH_DISABLED");

  const { data: subscriptions, error: subscriptionsError } = await supabase!.rpc(
    "kds_notification_get_push_subscriptions", { p_user_id: user.id },
  );
  if (subscriptionsError) throw subscriptionsError;
  if (!Array.isArray(subscriptions) || subscriptions.length === 0) {
    throw new Error("BROWSER_PUSH_NOT_SUBSCRIBED");
  }

  const now = Date.now();
  const lastSentAt = testPushLastSentAt.get(String(user.id)) || 0;
  if (now - lastSentAt < 30_000) throw new Error("PUSH_TEST_RATE_LIMITED");
  testPushLastSentAt.set(String(user.id), now);

  let parsedVapidJwk: any;
  try {
    parsedVapidJwk = JSON.parse(VAPID_PRIVATE_JWK);
  } catch {
    console.error("KDS_VAPID_DIAG", { stage: "parse", ok: false, secretLength: VAPID_PRIVATE_JWK.length });
    throw new Error("VAPID_PRIVATE_JWK_INVALID_JSON");
  }
  const vapidShape = {
    object: Boolean(parsedVapidJwk && typeof parsedVapidJwk === "object" && !Array.isArray(parsedVapidJwk)),
    ktyEC: parsedVapidJwk?.kty === "EC",
    curveP256: parsedVapidJwk?.crv === "P-256",
    x: typeof parsedVapidJwk?.x === "string",
    y: typeof parsedVapidJwk?.y === "string",
    d: typeof parsedVapidJwk?.d === "string",
    publicKeyPresent: Boolean(VAPID_PUBLIC_KEY),
    publicKeyLength: VAPID_PUBLIC_KEY.length,
  };
  console.info("KDS_VAPID_DIAG", vapidShape);
  if (!vapidShape.object || !vapidShape.ktyEC || !vapidShape.curveP256 || !vapidShape.x || !vapidShape.y || !vapidShape.d) {
    throw new Error("VAPID_PRIVATE_JWK_FORMAT_INVALID");
  }
  const publicPoint = new Uint8Array(65);
  publicPoint[0] = 4;
  const decodeB64Url = (value: string) => {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const raw = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  };
  const xBytes = decodeB64Url(parsedVapidJwk.x);
  const yBytes = decodeB64Url(parsedVapidJwk.y);
  if (xBytes.length === 32 && yBytes.length === 32) {
    publicPoint.set(xBytes, 1);
    publicPoint.set(yBytes, 33);
  }
  const expectedPublicKey = btoa(String.fromCharCode(...publicPoint))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  const publicKeyMatches = expectedPublicKey === VAPID_PUBLIC_KEY;
  console.info("KDS_VAPID_PUBLIC_MATCH", { matches: publicKeyMatches, expectedLength: expectedPublicKey.length, configuredLength: VAPID_PUBLIC_KEY.length });
  const vapidKeys = await webpush.importVapidKeys({
    privateKey: parsedVapidJwk,
    publicKey: {
      kty: "EC",
      crv: "P-256",
      x: parsedVapidJwk.x,
      y: parsedVapidJwk.y,
    },
  });
  const server = await webpush.ApplicationServer.new({
    contactInformation: VAPID_SUBJECT,
    vapidKeys,
  });
  const payload = JSON.stringify({
    title: "Тестовое уведомление · KADZI STORE",
    body: "Отлично! Push-уведомления работают. Это проверочное сообщение.",
    url: "/",
  });

  let vapidMismatchDetected = false;
  const outcomes = await Promise.all(subscriptions.map(async (subscription: any) => {
    try {
      await server.subscribe({
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      }).pushTextMessage(payload, { ttl: 300, urgency: webpush.Urgency.High });
      return true;
    } catch (error) {
      const gone = typeof (error as any)?.isGone === "function" && (error as any).isGone();
      if (gone) {
        await supabase!.rpc("kds_notification_remove_push", {
          p_user_id: user.id,
          p_endpoint: subscription.endpoint,
        });
      }
      const pushError = error as any;
      const pushResponse = pushError?.response instanceof Response ? pushError.response : null;
      const providerBody = pushResponse ? await pushResponse.clone().text().catch(() => "") : "";
      let providerOrigin = "unknown";
      try { providerOrigin = new URL(subscription.endpoint).origin; } catch { /* invalid endpoint */ }
      const isVapidMismatch = pushResponse?.status === 403 && /VAPID credentials.*do not correspond/i.test(providerBody);
      if (isVapidMismatch) {
        vapidMismatchDetected = true;
        try {
          await supabase!.rpc("kds_notification_remove_push", {
            p_user_id: user.id,
            p_endpoint: subscription.endpoint,
          });
        } catch (cleanupError) {
          console.error("KDS_VAPID_MISMATCH_SUBSCRIPTION_CLEANUP_FAILED", String(cleanupError).slice(0, 180));
        }
      }
      console.warn("KDS_TEST_PUSH_FAILED", {
        message: String(error).slice(0, 160),
        status: pushResponse?.status ?? null,
        statusText: pushResponse?.statusText ?? null,
        providerOrigin,
        vapidMismatch: isVapidMismatch,
        providerBody: providerBody.slice(0, 400),
      });
      return false;
    }
  }));

  const delivered = outcomes.filter(Boolean).length;
  if (vapidMismatchDetected) throw new Error("PUSH_SUBSCRIPTION_VAPID_MISMATCH");
  if (delivered === 0) throw new Error("PUSH_TEST_DELIVERY_FAILED");
  return { success: true, delivered, attempted: subscriptions.length };
}

async function authorizeInternalDispatch(req: Request) {
  const authorization = req.headers.get("authorization") || "";
  return Boolean(SERVICE_ROLE_KEY && constantEqual(authorization, "Bearer " + SERVICE_ROLE_KEY));
}

function statusForError(message: string) {
  if (["AUTH_REQUIRED", "TELEGRAM_SIGNATURE_INVALID", "TELEGRAM_INIT_DATA_INVALID", "TELEGRAM_USER_INVALID"].includes(message)) return 401;
  if (["TELEGRAM_LINK_INVALID_OR_EXPIRED", "EMAIL_CODE_EXPIRED", "EMAIL_CODE_INVALID", "EMAIL_CODE_ATTEMPTS_EXCEEDED", "PASSWORD_CODE_INVALID", "PASSWORD_CODE_EXPIRED", "PASSWORD_CODE_ATTEMPTS_EXCEEDED", "PASSWORD_CODE_REQUIRED", "PASSWORD_INVALID", "PASSWORD_REAUTHENTICATION_REQUIRED", "PASSWORD_CURRENT_REQUIRED", "PASSWORD_CURRENT_INVALID"].includes(message)) return 400;
  if (["EMAIL_DELIVERY_NOT_CONFIGURED", "TELEGRAM_NOT_CONFIGURED", "SERVER_CONFIGURATION_MISSING"].includes(message)) return 503;
  if (["TELEGRAM_ALREADY_LINKED", "KDS_ACCOUNT_ALREADY_LINKED", "EMAIL_ALREADY_VERIFIED", "EMAIL_CODE_RATE_LIMITED", "PASSWORD_CODE_RATE_LIMITED", "PASSWORD_CODE_DAILY_LIMIT", "PASSWORD_CHANGE_DAILY_LIMIT", "PUSH_ENDPOINT_ALREADY_USED", "PUSH_SUBSCRIPTION_VAPID_MISMATCH"].includes(message)) return 409;
  if (["EMAIL_NOT_VERIFIED", "ACCOUNT_EMAIL_NOT_VERIFIED", "TELEGRAM_NOT_LINKED", "BROWSER_PUSH_NOT_SUBSCRIBED", "BROWSER_PUSH_DISABLED", "MFA_REQUIRED"].includes(message)) return 403;
  if (message === "PUSH_TEST_RATE_LIMITED") return 429;
  if (message === "PUSH_TEST_DELIVERY_FAILED") return 502;
  if (["INVALID_EMAIL", "INVALID_EMAIL_CODE", "INVALID_NOTIFICATION_SETTINGS", "INVALID_PUSH_SUBSCRIPTION", "INVALID_PUSH_ENDPOINT", "TELEGRAM_LINK_TOKEN_MISSING", "TELEGRAM_LINK_TOKEN_INVALID", "PASSWORD_CHANNEL_INVALID"].includes(message)) return 400;
  if (message === "PASSWORD_CODE_DELIVERY_FAILED" || message === "PASSWORD_UPDATE_FAILED") return 502;
  if (message === "KDS_PROFILE_NOT_FOUND") return 404;
  return 500;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  const origin = req.headers.get("origin") || "";
  if (origin && !SITE_ORIGINS.has(origin)) return json(req, { error: "ORIGIN_NOT_ALLOWED" }, 403);
  if (req.method !== "POST") return json(req, { error: "METHOD_NOT_ALLOWED" }, 405);
  if (!SERVICE_ROLE_KEY || !supabase) return json(req, { error: "SERVER_CONFIGURATION_MISSING" }, 503);
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "");

    // VAPID public key is intentionally public; do not require a profile lookup to retrieve it.

    if (action === "dispatch_notification") {
      if (!await authorizeInternalDispatch(req)) return json(req, { error: "SERVICE_ROLE_REQUIRED" }, 401);
      const userId = String(body.user_id || "");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) return json(req, { error: "INVALID_USER_ID" }, 400);
      return json(req, await sendExternalNotification(userId, body));
    }


    if (action === "confirm_telegram_link") {
      return json(req, await confirmTelegramLink(req));
    }

    const passwordChangeAction = ["start_password_change_code", "verify_password_change_code", "complete_password_change"].includes(action);
    const authContext = await getAuthenticatedKdsUser(req, passwordChangeAction);
    const { user, authUser } = authContext;
    if (passwordChangeAction) {
      const authProviders = new Set<string>([
        String(authUser?.app_metadata?.provider || "").toLowerCase(),
        ...(Array.isArray(authUser?.app_metadata?.providers) ? authUser.app_metadata.providers.map((value: unknown) => String(value).toLowerCase()) : []),
        ...(Array.isArray(authUser?.identities) ? authUser.identities.map((identity: any) => String(identity?.provider || "").toLowerCase()) : []),
      ].filter(Boolean));
      if (authProviders.has("google")) {
        return json(req, { error: "GOOGLE_PASSWORD_CHANGE_DISABLED" }, 403);
      }
    }
    if (action === "start_password_change_code") return json(req, await startPasswordChangeCode(user, authUser, body));
    if (action === "verify_password_change_code") return json(req, await verifyPasswordChangeCode(user, body));
    if (action === "complete_password_change") {
      return json(req, await completePasswordChange(user, authUser, body, {
        accessToken: authContext.accessToken,
        apiKey: req.headers.get("apikey") || "",
        req,
      }));
    }
    if (action === "send_test_push") return json(req, await sendTestPush(user));
    if (action === "status") return json(req, await getStatus(user));
    if (action === "start_telegram_link") return json(req, await createTelegramLink(user, req));
    if (action === "send_email_code") return json(req, await sendEmailCode(user, body));
    if (action === "verify_email_code") return json(req, await verifyEmailCode(user, body));
    if (action === "save_preferences") return json(req, await updatePreferences(user, body));
    if (action === "save_push_subscription") return json(req, await savePushSubscription(user, body, req));
    if (action === "remove_push_subscription") return json(req, await removePushSubscription(user, body));
    if (action === "get_public_key") {
      if (!VAPID_PUBLIC_KEY) return json(req, { error: "PUSH_NOT_CONFIGURED" }, 503);
      return json(req, { public_key: VAPID_PUBLIC_KEY });
    }
    return json(req, { error: "UNKNOWN_ACTION" }, 400);
  } catch (error) {
    const raw = error as any;
    const message = error instanceof Error ? error.message : String(raw?.message || raw?.code || raw?.details || "NOTIFICATIONS_ERROR");
    console.error("KDS_NOTIFICATIONS_ERROR", { message, code: raw?.code || null, details: raw?.details || null, hint: raw?.hint || null });
    return json(req, { error: message }, statusForError(message));
  }
});
