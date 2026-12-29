import React, { useEffect, useState } from "react";
import {
  getSettings,
  login,
  signup,
  handleAuthCallback,
  oauthLogin,
  logout,
} from "@netlify/identity";

const production = location.hostname === "horstchess.netlify.app";
const intent = "hcGoogleStart";
const callback =
  production &&
  /(^#|&)(access_token|confirmation_token|error|error_description)=/.test(
    location.hash,
  );

export function GoogleButton({ fail, pending }) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (production)
      getSettings()
        .then((x) => setEnabled(x.providers.google))
        .catch(() => {});
  }, []);
  if (!enabled) return null;
  function begin() {
    try {
      sessionStorage.setItem(intent, String(Date.now()));
      oauthLogin("google");
    } catch (err) {
      if (err.message !== "Redirecting to OAuth provider")
        fail(Error("Разреши хранение данных сайта для входа через Google"));
    }
  }
  return (
    <>
      <button
        type="button"
        className="google"
        disabled={pending}
        onClick={begin}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M22.6 12.25c0-.76-.08-1.48-.2-2.18H12v4.12h6a5.1 5.1 0 0 1-2.24 3.4l3.52 2.7c2.12-1.98 3.32-4.74 3.32-8.04Z"
          />
          <path
            fill="#34A853"
            d="M12 23c2.95 0 5.4-.98 7.28-2.7l-3.52-2.71C14.72 18.3 13.5 18.7 12 18.7a6.62 6.62 0 0 1-6.27-4.6l-3.66 2.8A11 11 0 0 0 12 23Z"
          />
          <path
            fill="#FBBC05"
            d="M5.73 14.1a6.76 6.76 0 0 1 0-4.2l-3.66-2.8A11 11 0 0 0 1 12c0 1.77.4 3.43 1.07 4.9Z"
          />
          <path
            fill="#EA4335"
            d="M12 5.3c1.65 0 3 .58 4.19 1.65l3.14-3.13A10.56 10.56 0 0 0 12 1a11 11 0 0 0-9.93 6.1l3.66 2.8A6.61 6.61 0 0 1 12 5.3Z"
          />
        </svg>
        Войти через Google
      </button>
      <small>
        Первый вход через Google создаст отдельный профиль. Для старого профиля
        используй свой логин.
      </small>
    </>
  );
}

async function exchange(request, provider) {
  const access = decodeURIComponent(
    document.cookie.match(/(?:^|;\s*)nf_jwt=([^;]+)/)?.[1] || "",
  );
  if (!access) throw Error("Разреши cookie и повтори вход");
  try {
    return await request(provider, { access });
  } finally {
    logout().catch(() => {});
  }
}
export async function emailAuth(request, create, email, password) {
  if (!production)
    throw Error("Вход по почте доступен на horstchess.netlify.app");
  let user;
  try {
    if (!(await getSettings()).providers.email) throw Error();
    user = await (create ? signup : login)(email.trim(), password);
  } catch {
    throw Error(
      create
        ? "Не удалось зарегистрировать адрес. Если уже есть аккаунт, нажми «Вход»."
        : "Проверь почту, пароль и подтверждение адреса.",
    );
  }
  if (create && !user.confirmedAt) return null;
  return exchange(request, "email");
}
export async function finishGoogle(request) {
  if (!callback) return null;
  const started = Number(sessionStorage.getItem(intent));
  sessionStorage.removeItem(intent);
  try {
    if (new URLSearchParams(location.hash.slice(1)).has("confirmation_token")) {
      const confirmed = await handleAuthCallback();
      if (confirmed?.type !== "confirmation") throw Error("Подтверди почту");
      return exchange(request, "email");
    }
    if (!started || Date.now() - started > 900000)
      throw Error("Начни вход через Google заново");
    const result = await handleAuthCallback();
    if (result?.type !== "oauth" || !result.user)
      throw Error("Вход через Google отменён");
    return await exchange(request, "google");
  } finally {
    history.replaceState(null, "", location.pathname + location.search);
  }
}
export { callback };
