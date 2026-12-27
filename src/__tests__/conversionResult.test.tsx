import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../i18n";
import { ConversionResult } from "../components/ui/ConversionResult";

const mocks = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (command: string, args?: unknown) => mocks.invoke(command, args),
}));

const PATH = "C:/videos/été & l'ami_converted.mp4";

async function setup(platform: () => unknown, copy: () => unknown = () => null) {
  mocks.invoke.mockImplementation(async (command: string) =>
    command === "get_platform" ? platform() : copy()
  );
  const utils = render(<ConversionResult outputPath={PATH} onNewConversion={() => {}} />);
  await act(async () => {});
  return utils;
}

const clickCopy = () =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Copy file" }));
  });

describe("ConversionResult copy button", () => {
  beforeEach(async () => {
    mocks.invoke.mockReset();
    await i18n.changeLanguage("en");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([
    ["macos", () => "macos"],
    ["linux", () => "linux"],
    ["an undefined answer", () => undefined],
    ["a rejected call", () => { throw new Error("unknown command"); }],
  ])("is hidden for %s", async (_name, platform) => {
    await setup(platform);
    expect(screen.queryByRole("button", { name: "Copy file" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open folder" })).toBeInTheDocument();
  });

  it("copies the file, announces it, then restores the label after 2 s", async () => {
    await setup(() => "windows");
    vi.useFakeTimers();
    await clickCopy();
    expect(mocks.invoke).toHaveBeenCalledWith("copy_file_to_clipboard", { path: PATH });
    expect(screen.getByRole("button", { name: "File copied" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("File copied");

    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(screen.getByRole("button", { name: "Copy file" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it.each([
    ["file_not_found", "File not found."],
    ["clipboard_unavailable", "Could not copy. Try again."],
  ])("reports %s", async (code, message) => {
    await setup(() => "windows", () => { throw code; });
    await clickCopy();
    expect(screen.getByRole("status")).toHaveTextContent(message);
    expect(screen.getByRole("button", { name: "Copy file" })).toBeInTheDocument();
  });

  it("clears its timer when unmounted", async () => {
    const { unmount } = await setup(() => "windows");
    vi.useFakeTimers();
    await clickCopy();
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
