import { beforeEach, describe, expect, it } from "vitest";
import { applyTheme, getStoredTheme, type ThemeMode } from "@/lib/theme";

describe("applyTheme", () => {
  beforeEach(() => {
    document.documentElement.removeAttribute("data-theme");
    window.localStorage.clear();
  });

  it("sets data-theme='light' on documentElement", () => {
    applyTheme("light");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(getStoredTheme()).toBe("light");
  });

  it("sets data-theme='dark' on documentElement", () => {
    applyTheme("dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(getStoredTheme()).toBe("dark");
  });

  it("sets data-theme='system' on documentElement", () => {
    applyTheme("system");
    expect(document.documentElement.getAttribute("data-theme")).toBe("system");
    expect(getStoredTheme()).toBe("system");
  });

  it("defaults getStoredTheme to 'system' when unset or invalid", () => {
    expect(getStoredTheme()).toBe<ThemeMode>("system");
    window.localStorage.setItem("legal:theme", "unknown");
    expect(getStoredTheme()).toBe<ThemeMode>("system");
  });
});
