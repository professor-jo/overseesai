// Google Identity Services: the "Sign in with Google" button and automatic
// sign-in for returning users. The client ID comes from the backend
// (/auth/config), so it only has to be set in one place.
import api from "../api";

const GSI_SRC = "https://accounts.google.com/gsi/client";

let ready = null;          // Promise<google | null>
let credentialHandler = null;

/** Called with Google's ID token whenever the user signs in. */
export function setCredentialHandler(fn) {
  credentialHandler = fn;
}

function loadScript() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve();
    const existing = document.querySelector(`script[src="${GSI_SRC}"]`);
    const script = existing || Object.assign(document.createElement("script"), { src: GSI_SRC, async: true, defer: true });
    script.addEventListener("load", () => resolve(), { once: true });
    script.addEventListener("error", () => reject(new Error("Google script failed to load")), { once: true });
    if (!existing) document.head.appendChild(script);
  });
}

/** Resolves to the google object once ready, or null when Google sign-in isn't configured. */
export function loadGoogle() {
  if (!ready) {
    ready = (async () => {
      const { data } = await api.get("/auth/config");
      const clientId = data?.google_client_id;
      if (!clientId) return null;
      await loadScript();
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (res) => credentialHandler?.(res.credential),
        auto_select: true,            // returning users are signed in without a click
        cancel_on_tap_outside: true,
        use_fedcm_for_prompt: true,
      });
      return window.google;
    })().catch(() => {
      ready = null; // allow a retry later
      return null;
    });
  }
  return ready;
}

/** Ask Google to sign a returning user back in (One Tap / automatic). */
export async function promptGoogle() {
  const google = await loadGoogle();
  google?.accounts.id.prompt();
}

/** After an explicit sign-out, don't sign the user straight back in. */
export async function disableGoogleAutoSelect() {
  const google = await loadGoogle();
  google?.accounts.id.disableAutoSelect();
}
