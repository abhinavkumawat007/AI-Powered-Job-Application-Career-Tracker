import { useEffect, useRef, useState } from "react";
import { useTheme } from "../../context/ThemeContext";

const GSI_SCRIPT_SRC = "https://accounts.google.com/gsi/client";
let gsiScriptPromise = null;

function isConfiguredClientId(clientId) {
  return (
    typeof clientId === "string" &&
    clientId.trim().length > 0 &&
    !clientId.includes("replace-with-your-google")
  );
}

function loadGoogleIdentityScript() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Browser window unavailable"));
  }
  if (window.google?.accounts?.id) {
    return Promise.resolve(window.google);
  }
  if (gsiScriptPromise) {
    return gsiScriptPromise;
  }

  gsiScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GSI_SCRIPT_SRC}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve(window.google), { once: true });
      existing.addEventListener("error", () => reject(new Error("Failed to load Google Sign-In")), {
        once: true,
      });
      return;
    }

    const script = document.createElement("script");
    script.src = GSI_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.google?.accounts?.id) {
        resolve(window.google);
      } else {
        gsiScriptPromise = null;
        reject(new Error("Google Sign-In SDK unavailable after load"));
      }
    };
    script.onerror = () => {
      gsiScriptPromise = null;
      reject(new Error("Failed to load Google Sign-In script"));
    };
    document.head.appendChild(script);
  });

  return gsiScriptPromise;
}

function GoogleSignInButton({
  onCredential,
  onScriptError,
  text = "continue_with",
  disabled = false,
}) {
  const clientId = import.meta.env?.VITE_GOOGLE_CLIENT_ID;
  const configured = isConfiguredClientId(clientId);
  const containerRef = useRef(null);
  const callbackRef = useRef(onCredential);
  const disabledRef = useRef(disabled);
  const { resolvedTheme } = useTheme();
  const [sdkReady, setSdkReady] = useState(false);
  const [sdkError, setSdkError] = useState("");

  useEffect(() => {
    callbackRef.current = onCredential;
  }, [onCredential]);

  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  useEffect(() => {
    if (!configured) return undefined;
    let active = true;

    loadGoogleIdentityScript()
      .then((google) => {
        if (!active || !containerRef.current || !google?.accounts?.id) return;

        google.accounts.id.initialize({
          client_id: clientId.trim(),
          callback: (response) => {
            if (disabledRef.current) return;
            if (response?.credential) {
              callbackRef.current?.(response.credential);
            }
          },
          auto_select: false,
          cancel_on_tap_outside: true,
        });

        containerRef.current.innerHTML = "";
        const width = Math.min(Math.max(containerRef.current.offsetWidth || 320, 240), 400);
        google.accounts.id.renderButton(containerRef.current, {
          type: "standard",
          theme: resolvedTheme === "dark" ? "filled_black" : "outline",
          size: "large",
          text,
          shape: "pill",
          logo_alignment: "left",
          width,
        });

        setSdkReady(true);
        setSdkError("");
      })
      .catch((err) => {
        if (!active) return;
        const msg =
          "Google Sign-In could not be loaded right now. Check your network connection or sign in with email.";
        setSdkError(msg);
        onScriptError?.(err?.message || msg);
      });

    return () => {
      active = false;
    };
  }, [configured, clientId, resolvedTheme, text, onScriptError]);

  if (!configured) {
    return (
      <div
        role="note"
        className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-center text-xs text-[var(--text-muted)]"
      >
        Google Sign-In is unavailable until <code className="font-mono">VITE_GOOGLE_CLIENT_ID</code> is configured.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div
        ref={containerRef}
        className={`flex min-h-[44px] w-full items-center justify-center overflow-hidden rounded-full ${
          disabled ? "pointer-events-none opacity-60" : ""
        }`}
      />
      {!sdkReady && !sdkError && (
        <div className="h-[44px] w-full animate-pulse rounded-full border border-[var(--border)] bg-[var(--surface-subtle)]" />
      )}
      {sdkError && (
        <p role="alert" className="text-center text-xs text-[var(--warning)]">
          {sdkError}
        </p>
      )}
    </div>
  );
}

export default GoogleSignInButton;
