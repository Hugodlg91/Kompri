import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { IcnCheck, IcnCopy, IcnFolder, IcnExternalLink, IcnRefresh } from "./Icons";

interface ConversionResultProps {
  outputPath: string;
  onNewConversion: () => void;
}

export function ConversionResult({ outputPath, onNewConversion }: ConversionResultProps) {
  const { t } = useTranslation();
  const fileName = outputPath.split(/[\\/]/).pop() ?? outputPath;
  const [canCopy, setCanCopy] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "missing" | "failed">("idle");
  const copyTimer = useRef<number | undefined>(undefined);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    (async () => {
      try {
        // Only Windows can put a file on the clipboard for now.
        const platform = await invoke("get_platform");
        if (mounted.current) setCanCopy(platform === "windows");
      } catch { /* no button */ }
    })();
    return () => {
      mounted.current = false;
      window.clearTimeout(copyTimer.current);
    };
  }, []);

  const handleCopyFile = useCallback(async () => {
    window.clearTimeout(copyTimer.current);
    setCopyState("idle");
    try {
      await invoke("copy_file_to_clipboard", { path: outputPath });
      if (!mounted.current) return;
      setCopyState("copied");
      window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopyState("idle"), 2000);
    } catch (e) {
      console.error("copy_file_to_clipboard error:", e);
      if (mounted.current) setCopyState(String(e) === "file_not_found" ? "missing" : "failed");
    }
  }, [outputPath]);

  const copyError =
    copyState === "missing" ? t("result.copyMissing")
    : copyState === "failed" ? t("result.copyFailed")
    : null;

  const handleOpenFile = useCallback(async () => {
    try {
      await invoke("open_file", { path: outputPath });
    } catch (e) {
      console.error("open_file error:", e);
    }
  }, [outputPath]);

  const handleOpenFolder = useCallback(async () => {
    try {
      await invoke("open_folder", { file_path: outputPath });
    } catch (e) {
      console.error("open_folder error:", e);
    }
  }, [outputPath]);

  return (
    <div className="flex flex-col gap-3 animate-fade-in" style={{ minWidth: 0 }}>
      {/* Success card */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
          background: "rgba(16, 185, 129, 0.08)",
          backdropFilter: "var(--glass-blur)",
          WebkitBackdropFilter: "var(--glass-blur)",
          border: "1px solid rgba(16, 185, 129, 0.32)",
          boxShadow: "0 8px 24px rgba(16, 185, 129, 0.10), inset 0 1px 0 rgba(255, 255, 255, 0.15)",
          borderRadius: "16px",
          padding: "16px 18px",
        }}
      >
        {/* Check icon */}
        <div
          style={{
            width: "36px",
            height: "36px",
            borderRadius: "12px",
            background: "rgba(16, 185, 129, 0.15)",
            border: "1px solid rgba(16, 185, 129, 0.28)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            color: "var(--success)",
          }}
        >
          <IcnCheck size={16} strokeWidth={2.5} />
        </div>

        <div style={{ flex: "1 1 180px", minWidth: 0 }}>
          <p style={{ fontSize: "11px", fontWeight: 700, color: "var(--success)", letterSpacing: "0.06em", marginBottom: "2px" }}>
            {t("result.success").toUpperCase()}
          </p>
          <p style={{ fontSize: "12px", color: "var(--text-sub)" }} className="truncate" title={outputPath}>
            {fileName}
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", flexShrink: 0, maxWidth: "100%" }}>
          <button className="btn-ghost" onClick={handleOpenFile} style={{ flexShrink: 0, gap: "6px" }}>
            <IcnExternalLink size={14} />
            {t("result.openFile")}
          </button>
          <button className="btn-ghost" onClick={handleOpenFolder} style={{ flexShrink: 0, gap: "6px" }}>
            <IcnFolder size={14} />
            {t("result.openFolder")}
          </button>
          {canCopy && (
            <button className="btn-ghost" onClick={handleCopyFile} style={{ flexShrink: 0, gap: "6px" }}>
              {copyState === "copied" ? <IcnCheck size={14} /> : <IcnCopy size={14} />}
              {copyState === "copied" ? t("result.fileCopied") : t("result.copyFile")}
            </button>
          )}
        </div>

        {/* Always rendered so that screen readers hear the change. */}
        {canCopy && (
          <p
            role="status"
            className={copyError ? undefined : "sr-only"}
            style={copyError ? { flexBasis: "100%", fontSize: "12px", color: "var(--error)" } : undefined}
          >
            {copyError ?? (copyState === "copied" ? t("result.fileCopied") : "")}
          </p>
        )}
      </div>

      <button className="btn-primary" onClick={onNewConversion} style={{ width: "fit-content" }}>
        <IcnRefresh size={14} />
        {t("result.newConversion")}
      </button>
    </div>
  );
}
