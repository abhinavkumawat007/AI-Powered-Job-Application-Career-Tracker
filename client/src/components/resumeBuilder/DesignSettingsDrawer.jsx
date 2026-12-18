import { useEffect, useRef, useState } from "react";
import { Eye, Lock, RotateCcw, Undo2, X } from "lucide-react";
import {
  FORMATTING_PRESETS,
  MARGIN_PRESET_OPTIONS,
  PAGE_SIZE_OPTIONS,
  TEMPLATE_SETTING_LIMITS,
  createDefaultTemplateSettings,
  detectFormattingPreset,
  roundTemplateMetric,
} from "../../lib/resumeTemplateSchema";
import { MARGIN_PRESETS_PT } from "../../lib/resumePreviewModel";

const PAGE_LABELS = {
  A4: { label: "A4", detail: "210 × 297 mm" },
  LETTER: { label: "US Letter", detail: "8.5 × 11 in" },
};

const MARGIN_LABELS = {
  compact: `Compact (${MARGIN_PRESETS_PT.compact.top} pt)`,
  normal: `Normal (${MARGIN_PRESETS_PT.normal.top} pt)`,
  spacious: `Spacious (${MARGIN_PRESETS_PT.spacious.top} pt)`,
};

function NumericSettingControl({
  id,
  label,
  unit,
  field,
  value,
  limits,
  error,
  onChangeValue,
}) {
  const [editing, setEditing] = useState(null);
  const [localInputError, setLocalInputError] = useState("");
  const isFocused = editing?.field === field;
  const displayInput = isFocused ? editing.text : String(value);

  const handleSliderChange = (e) => {
    const num = Number(e.target.value);
    if (!Number.isFinite(num)) return;
    setLocalInputError("");
    onChangeValue(field, roundTemplateMetric(num, 2));
  };

  const handleNumberChange = (e) => {
    const raw = e.target.value;
    setEditing({ field, text: raw });

    const trimmed = raw.trim();
    if (!trimmed) {
      setLocalInputError(`Enter a value between ${limits.min} and ${limits.max}${unit ? ` ${unit}` : ""}.`);
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setLocalInputError(`${label} must be a finite number.`);
      return;
    }

    if (parsed < limits.min || parsed > limits.max) {
      setLocalInputError(
        `${label} must be between ${limits.min} and ${limits.max}${unit ? ` ${unit}` : ""}.`
      );
      return;
    }

    setLocalInputError("");
    onChangeValue(field, parsed);
  };

  const handleNumberBlur = () => {
    setEditing(null);
    setLocalInputError("");
  };

  const combinedError = localInputError || error;

  return (
    <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={`${id}-range`}
          className="text-xs font-medium text-[var(--text-primary)]"
        >
          {label}
        </label>
        <div className="flex items-center gap-1.5">
          <input
            id={`${id}-number`}
            type="number"
            aria-label={`${label} numeric input`}
            min={limits.min}
            max={limits.max}
            step={limits.step}
            value={displayInput}
            onFocus={() => setEditing({ field, text: String(value) })}
            onChange={handleNumberChange}
            onBlur={handleNumberBlur}
            className="w-20 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-right text-xs font-medium text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
          />
          {unit && (
            <span className="text-[11px] text-[var(--text-muted)]">{unit}</span>
          )}
        </div>
      </div>

      <input
        id={`${id}-range`}
        type="range"
        min={limits.min}
        max={limits.max}
        step={limits.step}
        value={value}
        onChange={handleSliderChange}
        className="w-full cursor-pointer accent-[var(--accent)]"
      />

      <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
        <span>
          {limits.min}
          {unit ? ` ${unit}` : ""}
        </span>
        <span>
          Default: {limits.default}
          {unit ? ` ${unit}` : ""}
        </span>
        <span>
          {limits.max}
          {unit ? ` ${unit}` : ""}
        </span>
      </div>

      {combinedError && (
        <p role="alert" className="text-xs text-[var(--error)]">
          {combinedError}
        </p>
      )}
    </div>
  );
}

function DesignSettingsDrawer({
  open,
  templateSettings,
  validationErrors = {},
  undoSnapshot,
  onClose,
  onViewPreviewMobile,
  onUpdateSetting,
  onApplyPreset,
  onConfirmResetDefaults,
  onUndoReset,
  returnFocusRef,
  restoreFocusOnClose = true,
}) {
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 1024 : false
  );
  const closeButtonRef = useRef(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const check = () => setIsMobileViewport(window.innerWidth < 1024);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      wasOpenRef.current = true;
      closeButtonRef.current?.focus();
    } else if (!open && wasOpenRef.current) {
      wasOpenRef.current = false;
      if (restoreFocusOnClose) {
        returnFocusRef?.current?.focus();
      }
    }
  }, [open, returnFocusRef, restoreFocusOnClose]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setConfirmResetOpen(false);
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const settings = {
    ...createDefaultTemplateSettings(),
    ...(templateSettings || {}),
  };
  const defaults = createDefaultTemplateSettings();
  const activePreset = detectFormattingPreset(settings);
  const isAtDefaults =
    settings.pageSize === defaults.pageSize &&
    settings.fontFamily === defaults.fontFamily &&
    settings.fontSize === defaults.fontSize &&
    settings.lineSpacing === defaults.lineSpacing &&
    settings.sectionSpacing === defaults.sectionSpacing &&
    settings.marginPreset === defaults.marginPreset &&
    settings.accentColor === defaults.accentColor;

  const handleClose = () => {
    setConfirmResetOpen(false);
    onClose();
  };

  return (
    <>
      {/* Backdrop rendered only on < lg so desktop Split users can interact with and see live preview unobstructed */}
      {isMobileViewport && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={handleClose}
          aria-hidden="true"
        />
      )}

      <aside
        role="dialog"
        aria-modal={isMobileViewport ? "true" : "false"}
        aria-labelledby="design-drawer-title"
        className="fixed inset-y-0 left-0 z-50 flex max-h-[100dvh] w-full max-w-sm flex-col border-r border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] shadow-[var(--shadow-lg)]"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-5 py-4">
          <div>
            <h2 id="design-drawer-title" className="text-base font-semibold">
              Design & Formatting
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Updates live preview without altering resume content.
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={handleClose}
            aria-label="Close design settings"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Locked single ATS template policy disclosure */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
              <Lock size={13} className="text-[var(--text-muted)]" />
              <span>Standard ATS Single-Column</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              Black text on white paper · Helvetica font family (fixed single-column layout for reliable machine parsing).
            </p>
          </div>

          {/* Formatting Presets */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wide text-[var(--text-secondary)] uppercase">
                Formatting Presets
              </span>
              {activePreset === "custom" && (
                <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)]">
                  Custom
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {Object.values(FORMATTING_PRESETS).map((preset) => {
                const selected = activePreset === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setConfirmResetOpen(false);
                      onApplyPreset(preset.key);
                    }}
                    className={`rounded-xl border px-2.5 py-2 text-center text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                      selected
                        ? "border-[var(--cta-bg)] bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                        : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              Presets adjust spacing, margins, and font size while preserving your page size and resume text.
            </p>
          </div>

          {/* Page Size */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold tracking-wide text-[var(--text-secondary)] uppercase">
              Page Size
            </span>
            <div className="grid grid-cols-2 gap-2">
              {PAGE_SIZE_OPTIONS.map((size) => {
                const active = settings.pageSize === size;
                const info = PAGE_LABELS[size];
                return (
                  <button
                    key={size}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setConfirmResetOpen(false);
                      onUpdateSetting("pageSize", size);
                    }}
                    className={`rounded-xl border px-3 py-2 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                      active
                        ? "border-[var(--cta-bg)] bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                        : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <p className="text-xs font-semibold">{info.label}</p>
                    <p className="mt-0.5 text-[10px] opacity-80">{info.detail}</p>
                  </button>
                );
              })}
            </div>
            {validationErrors["templateSettings.pageSize"] && (
              <p className="text-xs text-[var(--error)]">
                {validationErrors["templateSettings.pageSize"]}
              </p>
            )}
          </div>

          {/* Margin Presets */}
          <div className="space-y-2">
            <label
              htmlFor="design-margin-select"
              className="block text-xs font-semibold tracking-wide text-[var(--text-secondary)] uppercase"
            >
              Margins
            </label>
            <select
              id="design-margin-select"
              value={settings.marginPreset}
              onChange={(e) => {
                setConfirmResetOpen(false);
                onUpdateSetting("marginPreset", e.target.value);
              }}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
            >
              {MARGIN_PRESET_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {MARGIN_LABELS[opt] || opt}
                </option>
              ))}
            </select>
            {validationErrors["templateSettings.marginPreset"] && (
              <p className="text-xs text-[var(--error)]">
                {validationErrors["templateSettings.marginPreset"]}
              </p>
            )}
          </div>

          {/* Typography & Spacing Controls */}
          <div className="space-y-3">
            <span className="block text-xs font-semibold tracking-wide text-[var(--text-secondary)] uppercase">
              Typography & Spacing
            </span>

            <NumericSettingControl
              id="design-font-size"
              label="Font size"
              unit="pt"
              field="fontSize"
              value={settings.fontSize}
              limits={TEMPLATE_SETTING_LIMITS.fontSize}
              error={validationErrors["templateSettings.fontSize"]}
              onChangeValue={(f, v) => {
                setConfirmResetOpen(false);
                onUpdateSetting(f, v);
              }}
            />

            <NumericSettingControl
              id="design-line-spacing"
              label="Line spacing"
              unit="×"
              field="lineSpacing"
              value={settings.lineSpacing}
              limits={TEMPLATE_SETTING_LIMITS.lineSpacing}
              error={validationErrors["templateSettings.lineSpacing"]}
              onChangeValue={(f, v) => {
                setConfirmResetOpen(false);
                onUpdateSetting(f, v);
              }}
            />

            <NumericSettingControl
              id="design-section-spacing"
              label="Section spacing"
              unit="pt"
              field="sectionSpacing"
              value={settings.sectionSpacing}
              limits={TEMPLATE_SETTING_LIMITS.sectionSpacing}
              error={validationErrors["templateSettings.sectionSpacing"]}
              onChangeValue={(f, v) => {
                setConfirmResetOpen(false);
                onUpdateSetting(f, v);
              }}
            />
          </div>

          {/* Reset & Undo */}
          <div className="space-y-2 border-t border-[var(--border)] pt-4">
            {undoSnapshot && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-[var(--warning-soft)] px-3 py-2 text-xs text-[var(--warning)]">
                <span>Formatting reset to defaults (A4).</span>
                <button
                  type="button"
                  onClick={onUndoReset}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-500/40 px-2.5 py-1 font-medium hover:bg-amber-500/10"
                >
                  <Undo2 size={12} />
                  Undo
                </button>
              </div>
            )}

            {!confirmResetOpen ? (
              <button
                type="button"
                disabled={isAtDefaults}
                onClick={() => setConfirmResetOpen(true)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <RotateCcw size={13} />
                Reset Formatting to Defaults
              </button>
            ) : (
              <div className="space-y-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] p-3 text-xs">
                <p className="text-[var(--text-primary)]">
                  Reset all formatting settings—including restoring <strong>A4</strong> page size—without changing your resume content?
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(false)}
                    className="rounded-lg border border-[var(--border)] px-3 py-1.5 font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmResetOpen(false);
                      onConfirmResetDefaults();
                    }}
                    className="rounded-lg bg-[var(--cta-bg)] px-3 py-1.5 font-medium text-[var(--cta-fg)] hover:bg-[var(--cta-hover)]"
                  >
                    Confirm Reset
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--border)] px-5 py-3.5">
          {isMobileViewport ? (
            <button
              type="button"
              onClick={() => {
                setConfirmResetOpen(false);
                onViewPreviewMobile();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            >
              <Eye size={14} />
              View Preview
            </button>
          ) : (
            <span className="text-[11px] text-[var(--text-muted)]">
              Press Esc to close
            </span>
          )}

          <button
            type="button"
            onClick={handleClose}
            className="rounded-xl bg-[var(--cta-bg)] px-5 py-2 text-xs font-medium text-[var(--cta-fg)] hover:bg-[var(--cta-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            Done
          </button>
        </div>
      </aside>
    </>
  );
}

export default DesignSettingsDrawer;
