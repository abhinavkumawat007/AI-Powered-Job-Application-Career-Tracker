/**
 * Copies text to the system clipboard cleanly with a textarea fallback,
 * returning explicit accessible status feedback rather than throwing silently.
 */
export async function copyTextToClipboard(text) {
  const value = String(text ?? "");
  if (!value.trim()) {
    return { ok: false, message: "Nothing to copy." };
  }

  try {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      await navigator.clipboard.writeText(value);
      return { ok: true, message: "Copied to clipboard." };
    }
  } catch {
    // Fall through to execCommand fallback
  }

  try {
    if (typeof document !== "undefined") {
      const textarea = document.createElement("textarea");
      textarea.value = value;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      document.body.removeChild(textarea);
      if (copied) {
        return { ok: true, message: "Copied to clipboard." };
      }
    }
  } catch {
    // Handled below
  }

  return { ok: false, message: "Copy failed. Please select text manually." };
}
