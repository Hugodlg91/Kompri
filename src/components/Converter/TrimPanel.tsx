import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { convertFileSrc } from "@tauri-apps/api/core";
import {
  formatTimecode,
  isTrimActive,
  moveEnd,
  moveStart,
  parseTimecode,
  TrimRange,
} from "../../utils/trim";
import { IcnChevronRight, IcnRefresh } from "../ui/Icons";

interface TrimPanelProps {
  inputPath: string;
  duration: number;
  value: TrimRange;
  onChange: (r: TrimRange) => void;
  onReset: () => void;
  /** Owned by the parent: the panel unmounts while a conversion runs. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type Bound = "start" | "end";

/** Signed step in seconds for a slider key, or null if the key is not handled. */
function keyStep(key: string, shift: boolean): number | null {
  const arrow = shift ? 1 : 0.1;
  switch (key) {
    case "ArrowRight":
    case "ArrowUp":
      return arrow;
    case "ArrowLeft":
    case "ArrowDown":
      return -arrow;
    case "PageUp":
      return 10;
    case "PageDown":
      return -10;
    case "Home":
      return -Infinity;
    case "End":
      return Infinity;
    default:
      return null;
  }
}

function previewUrl(path: string): string | null {
  try {
    return convertFileSrc(path);
  } catch {
    // Outside Tauri (demo harness) there is no asset protocol.
    return null;
  }
}

function TimeField({
  label,
  seconds,
  onCommit,
}: {
  label: string;
  seconds: number;
  onCommit: (value: number) => void;
}) {
  // null = not being edited, show the current bound.
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    if (draft === null) return;
    const parsed = parseTimecode(draft);
    if (parsed !== null) onCommit(parsed);
    setDraft(null);
  };

  return (
    <label style={{ display: "flex", flexDirection: "column", gap: "5px", minWidth: 0 }}>
      <span style={{ fontSize: "10px", fontWeight: 600, color: "var(--muted)", letterSpacing: "0.08em", textTransform: "uppercase" }}>
        {label}
      </span>
      <input
        type="text"
        inputMode="decimal"
        className="glass-input"
        style={{ width: "100%", minWidth: 0, fontVariantNumeric: "tabular-nums" }}
        value={draft ?? formatTimecode(seconds)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          else if (e.key === "Escape") setDraft(null);
        }}
      />
    </label>
  );
}

export function TrimPanel({ inputPath, duration, value, onChange, onReset, open, onOpenChange }: TrimPanelProps) {
  const { t } = useTranslation();
  const max = Math.round(duration * 1000) / 1000;
  const src = previewUrl(inputPath);
  const active = isTrimActive(value, duration);
  const clipLength = t("trim.clipLength", { duration: formatTimecode(value.end_secs - value.start_secs) });

  // Collapsed by default, so the one-click presets stay on screen.
  const contentId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);

  const cardRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  // Media time of the first frame: not 0 when the file has a start_time.
  const offsetRef = useRef(0);
  const [loadedPath, setLoadedPath] = useState<string | null>(null);
  const [failedPath, setFailedPath] = useState<string | null>(null);
  const previewFailed = src === null || failedPath === inputPath;
  const ready = loadedPath === inputPath;

  // Converters stay mounted behind other sections: stop the sound when hidden.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || !cardRef.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => !entry.isIntersecting)) videoRef.current?.pause();
    });
    observer.observe(cardRef.current);
    return () => observer.disconnect();
  }, []);

  const seek = (secs: number) => {
    if (ready && videoRef.current) videoRef.current.currentTime = secs + offsetRef.current;
  };

  const setBound = (bound: Bound, secs: number) => {
    const next = bound === "start" ? moveStart(value, secs) : moveEnd(value, secs, max);
    onChange(next);
    seek(bound === "start" ? next.start_secs : next.end_secs);
  };

  const setFromPreview = (bound: Bound) => {
    const video = videoRef.current;
    if (!video) return;
    const position = video.currentTime - offsetRef.current;
    // Crossing the other bound releases it first.
    if (bound === "start") {
      const base = position > moveStart(value, max).start_secs ? { ...value, end_secs: max } : value;
      onChange(moveStart(base, position));
    } else {
      const base = position < moveEnd(value, 0, max).end_secs ? { ...value, start_secs: 0 } : value;
      onChange(moveEnd(base, position, max));
    }
  };

  const slider = (bound: Bound, label: string) => {
    const current = bound === "start" ? value.start_secs : value.end_secs;
    return (
      <input
        type="range"
        className={`trim-range trim-range-${bound}`}
        min={0}
        max={max}
        step={0.001}
        value={current}
        aria-label={label}
        aria-valuetext={formatTimecode(current)}
        onChange={(e) => setBound(bound, Number(e.target.value))}
        onKeyDown={(e) => {
          if (e.ctrlKey || e.metaKey || e.altKey) return;
          const step = keyStep(e.key, e.shiftKey);
          if (step === null) return;
          e.preventDefault();
          // Home/End overshoot on purpose: moveStart/moveEnd clamp them.
          setBound(bound, Math.min(Math.max(current + step, 0), max));
        }}
      />
    );
  };

  const toggle = () => {
    onOpenChange(!open);
    // The next <video> is a new element: wait for its metadata again.
    setLoadedPath(null);
  };

  const content = (
    <>
      {previewFailed ? (
        <p style={{ fontSize: "11px", lineHeight: 1.45, color: "var(--muted)" }}>
          {t("trim.previewUnavailable")}
        </p>
      ) : (
        <>
          <video
            key={inputPath}
            ref={videoRef}
            className="trim-preview"
            src={src}
            controls
            preload="metadata"
            onLoadedMetadata={(e) => {
              const video = e.currentTarget;
              // No picture (e.g. HEVC without a decoder) is as good as an error.
              if (video.videoWidth === 0) {
                setFailedPath(inputPath);
                return;
              }
              offsetRef.current = video.currentTime;
              setLoadedPath(inputPath);
            }}
            onError={() => setFailedPath(inputPath)}
          />
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
            <button type="button" className="btn-ghost" disabled={!ready} onClick={() => setFromPreview("start")}>
              {t("trim.setStart")}
            </button>
            <button type="button" className="btn-ghost" disabled={!ready} onClick={() => setFromPreview("end")}>
              {t("trim.setEnd")}
            </button>
          </div>
        </>
      )}

      <div
        className="trim-slider"
        style={{
          "--trim-from": value.start_secs / max,
          "--trim-to": value.end_secs / max,
        } as React.CSSProperties}
      >
        <div className="trim-track" />
        <div className="trim-selection" />
        {slider("start", t("trim.start"))}
        {slider("end", t("trim.end"))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "12px" }}>
        <TimeField label={t("trim.start")} seconds={value.start_secs} onCommit={(v) => setBound("start", v)} />
        <TimeField label={t("trim.end")} seconds={value.end_secs} onCommit={(v) => setBound("end", v)} />
      </div>

      <span className="glass-badge" style={{ alignSelf: "flex-start", fontVariantNumeric: "tabular-nums" }}>
        {clipLength}
      </span>
    </>
  );

  // Collapsed, the negative margins eat into the page gap: the line costs 40 px at 1000x680.
  return (
    <div ref={cardRef} className="card" style={open ? { padding: "14px 16px" } : { padding: "0 16px", margin: "-3px 0 -2px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
        <button
          ref={toggleRef}
          type="button"
          aria-expanded={open}
          aria-controls={contentId}
          onClick={toggle}
          style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "2px 12px", flex: 1, minWidth: 0, minHeight: "28px", borderRadius: "8px", textAlign: "left" }}
        >
          <span className="section-label" style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: 0 }}>
            <span style={{ display: "flex", transition: "transform 0.15s", transform: open ? "rotate(90deg)" : "rotate(0)" }}>
              <IcnChevronRight size={12} />
            </span>
            {t("trim.label")}
          </span>
          {!open && active && (
            <span style={{ display: "flex", flexWrap: "wrap", gap: "2px 10px", fontSize: "11px", fontVariantNumeric: "tabular-nums" }}>
              <span style={{ color: "var(--accent)", fontWeight: 600 }}>
                {formatTimecode(value.start_secs)} – {formatTimecode(value.end_secs)}
              </span>
              <span style={{ color: "var(--muted)" }}>{clipLength}</span>
            </span>
          )}
        </button>
        {(open || active) && (
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              onReset();
              // Collapsed, this button goes away with the trim: keep the focus.
              if (!open) toggleRef.current?.focus();
            }}
            disabled={!active}
            aria-label={t("trim.reset")}
            title={t("trim.reset")}
            style={{ padding: "5px 10px", fontSize: "11px", flexShrink: 0 }}
          >
            <IcnRefresh size={12} />
            {open && t("trim.reset")}
          </button>
        )}
      </div>

      <div
        id={contentId}
        hidden={!open}
        style={open ? { display: "flex", flexDirection: "column", gap: "12px", marginTop: "12px" } : undefined}
      >
        {open && content}
      </div>
    </div>
  );
}
