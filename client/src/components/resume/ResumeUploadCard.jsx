import { useState } from "react";
import { FileCheck2, FileText, Upload } from "lucide-react";

function ResumeUploadCard({
  file,
  sessionFile = null,
  onFileSelect,
  title = "Upload your resume",
  description = "Upload a text-based PDF resume.",
  error = "",
  onValidationError,
  children,
}) {
  const [localError, setLocalError] = useState("");

  const handleFileChange = (event) => {
    const selectedFile = event.target.files?.[0];
    if (!selectedFile) return;

    const isPdf =
      selectedFile.type === "application/pdf" ||
      selectedFile.name.toLowerCase().endsWith(".pdf");

    if (!isPdf) {
      const msg = "Please upload a PDF file.";
      setLocalError(msg);
      if (onValidationError) onValidationError(msg);
      return;
    }

    setLocalError("");
    if (onValidationError) onValidationError("");
    onFileSelect(selectedFile);
  };

  const canReuseSessionFile =
    sessionFile && (!file || file.name !== sessionFile.name || file !== sessionFile);

  const displayError = error || localError;

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)] sm:p-8">
      <div className="mx-auto max-w-2xl text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--cta-bg)] text-[var(--cta-fg)]">
          <Upload size={22} />
        </div>

        <h2 className="mt-4 text-lg font-semibold text-[var(--text-primary)]">
          {title}
        </h2>

        <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
          {description}
        </p>

        {canReuseSessionFile && (
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={() => {
                setLocalError("");
                if (onValidationError) onValidationError("");
                onFileSelect(sessionFile);
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
            >
              <FileCheck2 size={15} className="text-[var(--accent)]" />
              Use current session resume: {sessionFile.name}
            </button>
          </div>
        )}

        <label className="mt-6 flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)] px-6 py-10 transition hover:border-[var(--accent)] hover:bg-[var(--surface-hover)]">
          {file ? (
            <FileText size={24} className="text-[var(--accent)]" />
          ) : (
            <Upload size={24} className="text-[var(--text-muted)]" />
          )}

          <p className="mt-3 text-sm font-medium text-[var(--text-primary)]">
            {file ? file.name : "Click to upload your resume"}
          </p>

          <p className="mt-1 text-xs text-[var(--text-muted)]">
            PDF files only
          </p>

          <input
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileChange}
            className="hidden"
          />
        </label>

        {displayError && (
          <p className="mt-3 text-sm text-[var(--error)]">{displayError}</p>
        )}

        {children}
      </div>
    </section>
  );
}

export default ResumeUploadCard;
