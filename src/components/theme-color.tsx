"use client";

import { useEffect } from "react";
import { useTheme } from "next-themes";
import { syncThemeColorMeta, themeColorFor } from "@/lib/theme-color";

export function ThemeColor() {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    syncThemeColorMeta(themeColorFor(resolvedTheme));
  }, [resolvedTheme]);
  return null;
}

export function JournalThemeColor() {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    syncThemeColorMeta(resolvedTheme === "dark" ? "#1e2824" : "#f0f0e9");
    return () => syncThemeColorMeta(themeColorFor(resolvedTheme));
  }, [resolvedTheme]);
  return null;
}
