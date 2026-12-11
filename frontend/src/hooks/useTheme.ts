import { useCallback, useEffect, useState } from "react";

export type Theme = "light" | "dark";
const KEY = "nvm.theme";
const current = (): Theme => (document.documentElement.classList.contains("dark") ? "dark" : "light");

/** Light/dark theme: persisted, defaults to the OS preference, applied via the `dark` class on <html>. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(current);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#08090A" : "#FAFAFA");
    try { localStorage.setItem(KEY, theme); } catch { /* storage unavailable */ }
  }, [theme]);
  const toggle = useCallback(() => setTheme((t) => (t === "dark" ? "light" : "dark")), []);
  return { theme, toggle };
}
