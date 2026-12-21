// Meta WhatsApp Embedded Signup (v4): opens Meta's popup and resolves with the code + the ids the
// popup posts back. The code is exchanged server-side (it needs the app secret).

export interface SignupConfig { appId: string; configId: string; graphVersion: string }
export interface SignupResult { code: string; phoneNumberId?: string; wabaId?: string }
export class SignupCancelled extends Error {}

interface FbLoginResponse { authResponse?: { code?: string } | null }
interface FbSdk {
  init(o: { appId: string; autoLogAppEvents: boolean; xfbml: boolean; version: string }): void;
  login(cb: (r: FbLoginResponse) => void, o: Record<string, unknown>): void;
}
declare global { interface Window { FB?: FbSdk; fbAsyncInit?: () => void } }

let sdk: Promise<FbSdk> | null = null;
function loadSdk(appId: string, version: string): Promise<FbSdk> {
  sdk ??= new Promise<FbSdk>((resolve, reject) => {
    window.fbAsyncInit = () => {
      window.FB!.init({ appId, autoLogAppEvents: true, xfbml: false, version });
      resolve(window.FB!);
    };
    const s = document.createElement("script");
    s.src = "https://connect.facebook.net/en_US/sdk.js";
    s.async = true;
    s.crossOrigin = "anonymous";
    s.onerror = () => { sdk = null; reject(new Error("Facebook SDK failed to load")); };
    document.body.appendChild(s);
  });
  return sdk;
}

const SESSION_WAIT_MS = 15_000;

// coexistence: the number stays on the WhatsApp Business app too (onboarded by QR code on the phone).
export async function runEmbeddedSignup(cfg: SignupConfig, coexistence = false): Promise<SignupResult> {
  const FB = await loadSdk(cfg.appId, cfg.graphVersion);
  return new Promise<SignupResult>((resolve, reject) => {
    let code: string | null = null;
    let ids: Omit<SignupResult, "code"> | null = null;
    let settled = false;
    const settle = (fn: () => void) => { if (settled) return; settled = true; window.removeEventListener("message", onMessage); fn(); };
    const tryFinish = () => { if (code && ids) { const r = { code, ...ids }; settle(() => resolve(r)); } };

    // The popup's ids and the login callback arrive in either order.
    function onMessage(e: MessageEvent) {
      if (!e.origin.endsWith("facebook.com")) return;
      let d: { type?: string; event?: string; data?: Record<string, string> };
      try { d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch { return; }
      if (d?.type === "WA_EMBEDDED_SIGNUP") console.info("[whatsapp-signup]", d.event);
      if (d?.type !== "WA_EMBEDDED_SIGNUP") return;
      if (d.event?.startsWith("FINISH")) {
        if (!d.data?.phone_number_id || !d.data?.waba_id) return settle(() => reject(new Error("Nenhum número foi escolhido no cadastro da Meta.")));
        ids = { phoneNumberId: d.data.phone_number_id, wabaId: d.data.waba_id };
        tryFinish();
      } else if (d.event === "CANCEL") {
        settle(() => reject(new SignupCancelled()));
      } else if (d.event === "ERROR") {
        settle(() => reject(new Error(d.data?.error_message || "Erro no cadastro da Meta.")));
      }
    }
    window.addEventListener("message", onMessage);

    // Meta's SDK requires a plain (non-async) callback.
    FB.login((r) => {
      code = r.authResponse?.code ?? null;
      if (!code) return settle(() => reject(new SignupCancelled()));
      tryFinish();
      // No session message (seen with coexistence): the API finds the number from the granted token.
      setTimeout(() => { if (code) { const c = code; settle(() => resolve({ code: c })); } }, SESSION_WAIT_MS);
    }, { config_id: cfg.configId, response_type: "code", override_default_response_type: true, extras: coexistence ? { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" } : { setup: {} } });
  });
}
