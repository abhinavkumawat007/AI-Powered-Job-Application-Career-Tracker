import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import {
  BCRYPT_MAX_BYTES,
  MIN_PASSWORD_LENGTH,
  evaluatePasswordStrength,
} from "../../utils/authValidation";

function PasswordField({
  label,
  name,
  value,
  onChange,
  placeholder = "••••••••",
  autoComplete = "current-password",
  required = true,
  disabled = false,
  showGuidance = false,
  error = "",
  rightLabelAction = null,
}) {
  const [visible, setVisible] = useState(false);
  const inputId = useId();
  const helpId = useId();
  const errorId = useId();

  const strength = showGuidance ? evaluatePasswordStrength(value) : null;

  const strengthColor =
    !strength || strength.exceedsMaxBytes || strength.score <= 1
      ? "bg-[var(--error)]"
      : strength.score === 2
        ? "bg-[var(--warning)]"
        : "bg-[var(--success)]";

  const describedBy = [
    error ? errorId : null,
    showGuidance ? helpId : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={inputId}
          className="block text-sm font-medium text-[var(--text-primary)]"
        >
          {label}
        </label>
        {rightLabelAction}
      </div>

      <div className="relative mt-1.5">
        <input
          id={inputId}
          type={visible ? "text" : "password"}
          name={name}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required={required}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy || undefined}
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 pr-11 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition focus:border-[var(--border-strong)] focus:ring-2 focus:ring-[var(--accent-soft)] disabled:opacity-60"
        />

        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={visible}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>

      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-xs text-[var(--error)]">
          {error}
        </p>
      )}

      {showGuidance && (
        <div id={helpId} className="mt-2 space-y-1.5">
          {value && (
            <div className="flex items-center gap-2">
              <div className="grid flex-1 grid-cols-4 gap-1" aria-hidden="true">
                {[1, 2, 3, 4].map((step) => (
                  <span
                    key={step}
                    className={`h-1 rounded-full transition-colors ${
                      strength.exceedsMaxBytes
                        ? "bg-[var(--error)]"
                        : strength.score >= step
                          ? strengthColor
                          : "bg-[var(--border)]"
                    }`}
                  />
                ))}
              </div>
              <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                {strength.label}
              </span>
            </div>
          )}

          <p className="text-xs text-[var(--text-muted)]">
            Use at least {MIN_PASSWORD_LENGTH} characters (max {BCRYPT_MAX_BYTES} bytes). Mix letters, numbers, or symbols for stronger protection.
          </p>
        </div>
      )}
    </div>
  );
}

export default PasswordField;
