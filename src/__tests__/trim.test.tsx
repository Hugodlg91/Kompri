import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../i18n";
import { VideoConverter } from "../components/Converter/VideoConverter";
import { SettingsProvider } from "../context/SettingsContext";
import { buildOutputPath } from "../utils/path";
import {
  formatTimecode,
  isTrimActive,
  moveEnd,
  moveStart,
  parseTimecode,
  trimSuffix,
} from "../utils/trim";
import fr from "../locales/fr.json";
import en from "../locales/en.json";
import es from "../locales/es.json";
import de from "../locales/de.json";
import pt from "../locales/pt.json";

type EventHandler = (event: { payload: unknown }) => void;

// Some Node versions expose a localStorage without methods.
if (typeof globalThis.localStorage?.setItem !== "function") {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, String(value)),
      removeItem: (key: string) => store.delete(key),
      clear: () => store.clear(),
    },
  });
}

const mocks = vi.hoisted(() => ({
  drops: new Set<EventHandler>(),
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (command: string, args?: unknown) => mocks.invoke(command, args),
  convertFileSrc: (path: string) => `asset://${path}`,
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: () => Promise.resolve(() => {}),
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    onDragDropEvent: (handler: EventHandler) => {
      mocks.drops.add(handler);
      return Promise.resolve(() => mocks.drops.delete(handler));
    },
  }),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));

const ESTIMATE = {
  already_under_target: false,
  source_size_bytes: 40_000_000,
  target_bytes: 20_000_000,
  budget_bytes: 19_000_000,
  video_kbps: 2000,
  audio_kbps: 96,
  target_width: 1920,
  target_height: 1080,
  target_fps: 60,
  downscaled: false,
  fps_reduced: false,
};

type Handler = (args: any) => unknown;
let handlers: Record<string, Handler>;

const info = (duration: number) => ({ duration, width: 1920, height: 1080, file_size: 40_000_000 });

const callsTo = (command: string) =>
  mocks.invoke.mock.calls.filter(([c]) => c === command).map(([, args]) => args);

const flush = () => act(async () => {});

async function drop(path: string) {
  await act(async () => {
    mocks.drops.forEach((h) => h({ payload: { type: "drop", paths: [path] } }));
  });
}

async function setup({ open = true } = {}) {
  const utils = render(
    <SettingsProvider>
      <VideoConverter />
    </SettingsProvider>
  );
  await flush();
  await drop("C:/videos/game.mp4");
  if (open) await togglePanel();
  return utils;
}

const toggleButton = () => screen.getByRole("button", { name: /^Trim video/ });
const queryToggle = () => screen.queryByRole("button", { name: /^Trim video/ });
const togglePanel = () => act(async () => { fireEvent.click(toggleButton()); });

const startSlider = () => screen.getByRole("slider", { name: "Start" });
const endSlider = () => screen.getByRole("slider", { name: "End" });
const startField = () => screen.getByRole("textbox", { name: "Start" });
const endField = () => screen.getByRole("textbox", { name: "End" });
const click = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
};

/** Type a bound in a text field and validate with Enter. */
function type(field: HTMLElement, text: string) {
  fireEvent.change(field, { target: { value: text } });
  fireEvent.keyDown(field, { key: "Enter" });
}

function loadPreview(container: HTMLElement, { width = 1920, currentTime = 0 } = {}) {
  const video = container.querySelector("video")!;
  Object.defineProperty(video, "videoWidth", { configurable: true, value: width });
  Object.defineProperty(video, "currentTime", { configurable: true, writable: true, value: currentTime });
  fireEvent.loadedMetadata(video);
  return video;
}

beforeEach(async () => {
  mocks.drops.clear();
  mocks.invoke.mockReset();
  await i18n.changeLanguage("en");
  handlers = {
    get_settings: () => ({ language: "en", theme: "dark", output_dir: null, default_video_format: "mp4" }),
    get_media_info: () => info(60),
    estimate_target_size: () => ESTIMATE,
    convert_video: (args) => args.output_path,
    compress_video_to_size: (args) => args.output_path,
  };
  mocks.invoke.mockImplementation(async (command: string, args: unknown) => handlers[command]?.(args));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("trim utilities", () => {
  it("parses timecodes and rejects anything else", () => {
    expect(parseTimecode("12.5")).toBe(12.5);
    expect(parseTimecode("12,5")).toBe(12.5);
    expect(parseTimecode("90")).toBe(90);
    expect(parseTimecode(" 1:02.5 ")).toBe(62.5);
    expect(parseTimecode("1:02:03.250")).toBe(3723.25);
    for (const bad of ["", "abc", "-3", "1:", ":5", "1:90", "1:2:3:4", "1.5:00", "1e3", "12s"]) {
      expect(parseTimecode(bad), bad).toBeNull();
    }
  });

  it("formats timecodes with milliseconds", () => {
    expect(formatTimecode(0)).toBe("0:00.000");
    expect(formatTimecode(20.5)).toBe("0:20.500");
    expect(formatTimecode(59.9999)).toBe("1:00.000");
    expect(formatTimecode(3723.25)).toBe("1:02:03.250");
  });

  it("clamps both bounds and rounds to the millisecond", () => {
    const range = { start_secs: 10, end_secs: 20 };
    expect(moveStart(range, -5)).toEqual({ start_secs: 0, end_secs: 20 });
    expect(moveStart(range, 25)).toEqual({ start_secs: 19.5, end_secs: 20 });
    expect(moveStart(range, 1.23456)).toEqual({ start_secs: 1.235, end_secs: 20 });
    expect(moveEnd(range, 0, 60)).toEqual({ start_secs: 10, end_secs: 10.5 });
    expect(moveEnd(range, 99, 60)).toEqual({ start_secs: 10, end_secs: 60 });
  });

  it("is active only when the range is shorter than the video", () => {
    expect(isTrimActive(null, 60)).toBe(false);
    expect(isTrimActive({ start_secs: 0, end_secs: 60 }, 60.0004)).toBe(false);
    expect(isTrimActive({ start_secs: 0.001, end_secs: 60 }, 60)).toBe(true);
    expect(isTrimActive({ start_secs: 0, end_secs: 59 }, 60)).toBe(true);
  });

  it("builds a suffix without useless zeros and leaves default paths unchanged", () => {
    expect(trimSuffix({ start_secs: 20.5, end_secs: 27.75 })).toBe("_clip_20.5s-27.75s");
    expect(trimSuffix({ start_secs: 0, end_secs: 7 })).toBe("_clip_0s-7s");
    expect(buildOutputPath("/a/v.mp4", "mkv")).toBe("/a/v_converted.mkv");
    expect(buildOutputPath("/a/v.mp4", "mkv", undefined, "_clip_1s-2s")).toBe("/a/v_clip_1s-2s.mkv");
  });
});

describe("VideoConverter trimming", () => {
  it("is collapsed by default, without any video element", async () => {
    const { container } = await setup({ open: false });
    expect(toggleButton()).toHaveAttribute("aria-expanded", "false");
    const content = document.getElementById(toggleButton().getAttribute("aria-controls")!)!;
    expect(content).not.toBeVisible();
    expect(container.querySelector("video")).not.toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reset trim" })).not.toBeInTheDocument();

    await togglePanel();
    expect(toggleButton()).toHaveAttribute("aria-expanded", "true");
    expect(content).toBeVisible();
    expect(content).toContainElement(container.querySelector("video"));
    expect(screen.getAllByRole("slider")).toHaveLength(2);
  });

  it("keeps an active trim when collapsed, shows it and still sends it", async () => {
    const { container } = await setup();
    type(startField(), "20.5");
    type(endField(), "27.75");
    await togglePanel();

    expect(container.querySelector("video")).not.toBeInTheDocument();
    expect(toggleButton()).toHaveTextContent("0:20.500 – 0:27.750");
    expect(toggleButton()).toHaveTextContent("Clip length: 0:07.250");
    // The reset button sits next to the toggle, never inside it.
    expect(toggleButton().querySelector("button")).toBeNull();
    expect(screen.getByRole("button", { name: "Reset trim" })).toBeEnabled();

    await click("Convert");
    expect(callsTo("convert_video")[0]).toMatchObject({
      output_path: "C:/videos/game_clip_20.5s-27.75s.mp4",
      trim: { start_secs: 20.5, end_secs: 27.75 },
    });
  });

  it("resets from the collapsed line and keeps the focus there", async () => {
    await setup();
    type(startField(), "20");
    await togglePanel();
    await click("Reset trim");
    expect(screen.queryByRole("button", { name: "Reset trim" })).not.toBeInTheDocument();
    expect(toggleButton()).not.toHaveTextContent("0:20.000");
    expect(toggleButton()).toHaveFocus();
    await click("Convert");
    expect(callsTo("convert_video")[0]).not.toHaveProperty("trim");
  });

  it("collapses again, without trim, on a new file or a new conversion", async () => {
    const expectFresh = () => {
      expect(toggleButton()).toHaveAttribute("aria-expanded", "false");
      expect(toggleButton()).not.toHaveTextContent("0:20.000");
      expect(screen.queryByRole("button", { name: "Reset trim" })).not.toBeInTheDocument();
    };
    await setup();
    type(startField(), "20");
    await drop("C:/videos/other.mp4");
    expectFresh();

    await togglePanel();
    type(startField(), "20");
    await click("Convert");
    await click("New conversion");
    await drop("C:/videos/other.mp4");
    expectFresh();
  });

  it.each(["cancelled", "boom"])("stays open with its range after a conversion ending in %s", async (failure) => {
    handlers.convert_video = () => Promise.reject(failure);
    await setup();
    type(startField(), "20");
    await click("Convert");
    expect(callsTo("convert_video")).toHaveLength(1);
    expect(toggleButton()).toHaveAttribute("aria-expanded", "true");
    expect(startField()).toHaveValue("0:20.000");
  });

  it("waits for the new video's metadata after reopening", async () => {
    const { container } = await setup();
    loadPreview(container);
    expect(screen.getByRole("button", { name: "Start here" })).toBeEnabled();
    await togglePanel();
    await togglePanel();
    expect(screen.getByRole("button", { name: "Start here" })).toBeDisabled();
  });

  it("sends no trim key when nothing is trimmed", async () => {
    await setup();
    await click("Convert");
    expect(callsTo("convert_video")[0]).not.toHaveProperty("trim");
    expect(callsTo("convert_video")[0].output_path).toBe("C:/videos/game_converted.mp4");

    await click("New conversion");
    await drop("C:/videos/game.mp4");
    await togglePanel();
    await click("Discord (20 MB)");
    await click("Convert");
    expect(callsTo("estimate_target_size")[0]).not.toHaveProperty("trim");
    expect(callsTo("compress_video_to_size")[0]).not.toHaveProperty("trim");
  });

  it("sends the trim to estimation and target size, with a _clip_ name", async () => {
    handlers.estimate_target_size = () => ({ ...ESTIMATE, already_under_target: true });
    await setup();
    type(startField(), "20.5");
    type(endField(), "27,75");
    expect(screen.getByText("Clip length: 0:07.250")).toBeInTheDocument();
    expect(screen.getByText(/game_clip_20\.5s-27\.75s\.mp4/)).toBeInTheDocument();

    vi.useFakeTimers();
    await click("Discord (20 MB)");
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    const trim = { start_secs: 20.5, end_secs: 27.75 };
    expect(callsTo("estimate_target_size")).toEqual([
      { input_path: "C:/videos/game.mp4", target_mb: 20, codec: "h264", trim },
    ]);
    // The whole file being small says nothing about the clip.
    expect(screen.queryByRole("button", { name: /copy as-is/i })).not.toBeInTheDocument();

    await click("Convert");
    expect(callsTo("compress_video_to_size")[0]).toMatchObject({
      output_path: "C:/videos/game_clip_20.5s-27.75s.mp4",
      copy_if_under: false,
      trim,
    });
    expect(callsTo("compress_video_to_size")[0].trim).toEqual(trim);
  });

  it("sends the trim to a regular conversion and keeps it after an error", async () => {
    handlers.convert_video = () => { throw "trim_empty"; };
    await setup();
    type(startField(), "20.5");
    type(endField(), "27.75");
    await click("Convert");
    expect(callsTo("convert_video")[0]).toMatchObject({
      output_path: "C:/videos/game_clip_20.5s-27.75s.mp4",
      trim: { start_secs: 20.5, end_secs: 27.75 },
    });
    expect(screen.getByText(/This clip contains no video frames/)).toBeInTheDocument();
    expect(startField()).toHaveValue("0:20.500");
    expect(endField()).toHaveValue("0:27.750");
  });

  it("translates trim errors from the estimation", async () => {
    handlers.estimate_target_size = () => { throw "trim_too_short"; };
    await setup();
    await click("Discord (20 MB)");
    expect(screen.getByText("The clip must be at least 0.5 seconds long.")).toBeInTheDocument();
  });

  it("estimates once, 300 ms after the handle stops moving", async () => {
    await setup();
    await click("Discord (20 MB)");
    expect(callsTo("estimate_target_size")).toHaveLength(1);
    expect(screen.getByText(/2000 kbps/)).toBeInTheDocument();

    vi.useFakeTimers();
    for (const value of ["5", "8", "12"]) {
      fireEvent.change(startSlider(), { target: { value } });
      expect(screen.queryByText(/2000 kbps/)).not.toBeInTheDocument();
      await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    }
    expect(callsTo("estimate_target_size")).toHaveLength(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(callsTo("estimate_target_size")).toHaveLength(2);
    expect(callsTo("estimate_target_size")[1].trim).toEqual({ start_secs: 12, end_secs: 60 });
  });

  it("ignores an older estimate during the debounce and shows only the latest result", async () => {
    await setup();
    await click("Discord (20 MB)");
    vi.useFakeTimers();
    let resolveOld!: (value: typeof ESTIMATE) => void;
    handlers.estimate_target_size = () => new Promise<typeof ESTIMATE>((resolve) => {
      resolveOld = resolve;
    });
    fireEvent.change(startSlider(), { target: { value: "5" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    fireEvent.change(startSlider(), { target: { value: "12" } });
    await act(async () => { resolveOld({ ...ESTIMATE, video_kbps: 3000 }); });
    expect(screen.queryByText(/kbps/)).not.toBeInTheDocument();

    handlers.estimate_target_size = () => ({ ...ESTIMATE, video_kbps: 4000 });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(screen.getByText(/4000 kbps/)).toBeInTheDocument();
  });

  it("clears the trim on a new file and ignores a late media info answer", async () => {
    let answerSlow!: (value: unknown) => void;
    handlers.get_media_info = ({ input_path }) =>
      input_path.includes("slow") ? new Promise((resolve) => { answerSlow = resolve; }) : info(60);

    await setup();
    type(startField(), "10");
    await drop("C:/videos/slow.mp4");
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    await drop("C:/videos/other.mp4");
    await togglePanel();
    expect(startField()).toHaveValue("0:00.000");
    expect(screen.getByRole("button", { name: "Reset trim" })).toBeDisabled();

    await act(async () => { answerSlow(info(5)); });
    expect(endField()).toHaveValue("1:00.000");
  });

  it.each([0, 0.9, Infinity])("shows no panel for a duration of %s", async (duration) => {
    handlers.get_media_info = () => info(duration);
    await setup({ open: false });
    expect(screen.getByRole("button", { name: "Convert" })).toBeInTheDocument();
    expect(queryToggle()).not.toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  });

  it("shows no panel in batch mode", async () => {
    await setup();
    expect(screen.getAllByRole("slider")).toHaveLength(2);
    await click("Batch");
    await drop("C:/videos/game.mp4");
    expect(screen.getByRole("button", { name: "Convert (1)" })).toBeInTheDocument();
    expect(queryToggle()).not.toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  });

  it.each([
    ["an error event", (c: HTMLElement) => fireEvent.error(c.querySelector("video")!)],
    ["a video without picture", (c: HTMLElement) => loadPreview(c, { width: 0 })],
  ])("hides the preview on %s but keeps the slider", async (_name, fail) => {
    const { container } = await setup();
    await act(async () => { fail(container); });
    expect(container.querySelector("video")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start here" })).not.toBeInTheDocument();
    expect(screen.getByText(/Preview unavailable for this format/)).toBeInTheDocument();
    fireEvent.change(endSlider(), { target: { value: "30" } });
    expect(endField()).toHaveValue("0:30.000");

    // A new file tries the preview again.
    await drop("C:/videos/next.mp4");
    await togglePanel();
    expect(container.querySelector("video")).toHaveAttribute("src", "asset://C:/videos/next.mp4");
  });

  it("subtracts the start_time offset from the preview position", async () => {
    const { container } = await setup();
    const video = loadPreview(container, { currentTime: 4.978 });

    video.currentTime = 24.978;
    await click("Start here");
    expect(startField()).toHaveValue("0:20.000");

    video.currentTime = 34.978;
    await click("End here");
    expect(endField()).toHaveValue("0:30.000");

    // Moving a handle seeks the preview, offset included.
    type(startField(), "25");
    expect(video.currentTime).toBeCloseTo(29.978, 3);
  });

  it("releases the other bound when the position crosses it", async () => {
    const { container } = await setup();
    const video = loadPreview(container);
    type(startField(), "10");
    type(endField(), "20");

    video.currentTime = 40;
    await click("Start here");
    expect(startField()).toHaveValue("0:40.000");
    expect(endField()).toHaveValue("1:00.000");

    video.currentTime = 5;
    await click("End here");
    expect(startField()).toHaveValue("0:00.000");
    expect(endField()).toHaveValue("0:05.000");
  });

  it("moves the handles with the keyboard", async () => {
    await setup();
    const press = (slider: () => HTMLElement, key: string, shiftKey = false) =>
      fireEvent.keyDown(slider(), { key, shiftKey });

    press(startSlider, "ArrowRight");
    expect(startSlider()).toHaveAttribute("aria-valuetext", "0:00.100");
    press(startSlider, "ArrowRight", true);
    expect(startSlider()).toHaveAttribute("aria-valuetext", "0:01.100");
    press(startSlider, "ArrowLeft");
    expect(startSlider()).toHaveAttribute("aria-valuetext", "0:01.000");
    press(startSlider, "PageUp");
    expect(startSlider()).toHaveAttribute("aria-valuetext", "0:11.000");
    press(startSlider, "End");
    expect(startSlider()).toHaveAttribute("aria-valuetext", "0:59.500");
    press(startSlider, "Home");
    expect(startSlider()).toHaveAttribute("aria-valuetext", "0:00.000");

    press(endSlider, "PageDown");
    expect(endSlider()).toHaveAttribute("aria-valuetext", "0:50.000");
    press(endSlider, "Home");
    expect(endSlider()).toHaveAttribute("aria-valuetext", "0:00.500");
    press(endSlider, "End");
    expect(endSlider()).toHaveAttribute("aria-valuetext", "1:00.000");
  });

  it("restores an unreadable field, clamps on blur and resets", async () => {
    await setup();
    type(startField(), "10");
    type(startField(), "soon");
    expect(startField()).toHaveValue("0:10.000");

    fireEvent.change(endField(), { target: { value: "2" } });
    fireEvent.blur(endField());
    expect(endField()).toHaveValue("0:10.500");

    await click("Reset trim");
    expect(startField()).toHaveValue("0:00.000");
    expect(endField()).toHaveValue("1:00.000");
  });

  it("pauses the preview when the section is hidden", async () => {
    let notify!: (entries: { isIntersecting: boolean }[]) => void;
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback: typeof notify) { notify = callback; }
      observe() {}
      disconnect() {}
    });
    const { container } = await setup();
    const video = container.querySelector("video")!;
    video.pause = vi.fn();
    act(() => notify([{ isIntersecting: false }]));
    expect(video.pause).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe("trim and copy translations", () => {
  const keys = [
    ...["label", "start", "end", "clipLength", "reset", "setStart", "setEnd", "previewUnavailable",
      "errorRange", "errorTooShort", "errorDuration", "errorEmpty"].map((k) => `trim.${k}`),
    ...["copyFile", "fileCopied", "copyFailed", "copyMissing"].map((k) => `result.${k}`),
  ];

  it.each(Object.entries({ fr, en, es, de, pt }))("has every key in %s", (_lang, locale) => {
    for (const key of keys) {
      const [section, name] = key.split(".");
      const value = (locale as unknown as Record<string, Record<string, string>>)[section]?.[name];
      expect(value?.trim(), key).toBeTruthy();
    }
  });
});
