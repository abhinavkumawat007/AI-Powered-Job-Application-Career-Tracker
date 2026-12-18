import { useEffect, useMemo, useRef, useState } from "react";
import { Info } from "lucide-react";
import {
  buildResumePreviewModel,
  calculateEstimatedPageCount,
} from "../../lib/resumePreviewModel";
import ResumePreviewToolbar from "./ResumePreviewToolbar";
import ResumeDocument from "./ResumeDocument";

function ResumePreviewPanel({ draft, isSplitMode = false }) {
  const [zoomMode, setZoomMode] = useState("fit");
  const [stageWidth, setStageWidth] = useState(0);
  const [unscaledFlowHeight, setUnscaledFlowHeight] = useState(0);

  const stageRef = useRef(null);
  const innerFlowRef = useRef(null);

  const model = useMemo(() => buildResumePreviewModel(draft), [draft]);
  const { pageSpec, marginsPx, usableHeightPx } = model.settings;

  // Observe available stage width for Fit-to-Width calculation
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;

    const updateWidth = () => {
      const rectWidth = el.clientWidth;
      if (rectWidth > 0) setStageWidth(rectWidth);
    };
    updateWidth();

    const observer = new ResizeObserver(() => updateWidth());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Observe unscaled inner document content flow height cleanly (independent of zoom)
  useEffect(() => {
    const el = innerFlowRef.current;
    if (!el) return undefined;

    const measure = () => {
      setUnscaledFlowHeight(el.scrollHeight || 0);
    };
    measure();

    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => measure());
    observer.observe(el);
    return () => observer.disconnect();
  }, [model]);

  const fitScale = useMemo(() => {
    if (!stageWidth || stageWidth <= 40) return 0.65;
    const available = Math.max(220, stageWidth - 28);
    return Math.min(1, Math.max(0.32, available / pageSpec.widthPx));
  }, [stageWidth, pageSpec.widthPx]);

  const effectiveScale = zoomMode === "fit" ? fitScale : Number(zoomMode) || 1;

  const estimatedPages = useMemo(
    () => calculateEstimatedPageCount(unscaledFlowHeight, usableHeightPx),
    [unscaledFlowHeight, usableHeightPx]
  );

  const unscaledPaperHeight = Math.max(
    pageSpec.heightPx,
    marginsPx.top + marginsPx.bottom + Math.max(unscaledFlowHeight, estimatedPages * usableHeightPx)
  );

  const scaledWidthPx = Math.ceil(pageSpec.widthPx * effectiveScale);
  const scaledHeightPx = Math.ceil(unscaledPaperHeight * effectiveScale);

  return (
    <div className="flex min-w-0 flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)]">
      <ResumePreviewToolbar
        pageSpec={pageSpec}
        estimatedPages={estimatedPages}
        zoomMode={zoomMode}
        effectiveScale={effectiveScale}
        onChangeZoom={setZoomMode}
      />

      {model.isEmptyDraft && (
        <div className="mx-4 mt-3 flex items-start gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
          <Info size={15} className="mt-0.5 shrink-0 text-[var(--info)]" />
          <span>
            This draft is currently empty. Add your name, summary, skills, or
            projects in the editor to see your monochrome ATS resume update live.
          </span>
        </div>
      )}

      <div
        ref={stageRef}
        data-testid="resume-preview-stage"
        className={`min-w-0 p-3 sm:p-4 ${
          isSplitMode ? "overflow-auto xl:max-h-[calc(100dvh-10.5rem)]" : "overflow-x-auto"
        }`}
        style={{ backgroundColor: "var(--surface-subtle)" }}
      >
        <div
          className="mx-auto"
          style={{
            width: `${scaledWidthPx}px`,
            height: `${scaledHeightPx}px`,
          }}
        >
          <div
            style={{
              width: `${pageSpec.widthPx}px`,
              transform: `scale(${effectiveScale})`,
              transformOrigin: "top left",
            }}
          >
            <ResumeDocument
              model={model}
              estimatedPages={estimatedPages}
              innerFlowRef={innerFlowRef}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export default ResumePreviewPanel;
