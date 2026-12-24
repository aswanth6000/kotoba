"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { Toggle } from "@/components/ui/toggle";

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const isDark = resolvedTheme !== "light";

  return (
    <Toggle
      className="size-[38px] text-muted-foreground hover:text-foreground max-[700px]:size-[34px] max-[370px]:size-8"
      pressed={mounted && isDark}
      onPressedChange={(pressed) => setTheme(pressed ? "dark" : "light")}
      aria-label={mounted ? (isDark ? "Switch to light mode" : "Switch to dark mode") : "Change color theme"}
      title={mounted ? (isDark ? "Light mode" : "Dark mode") : "Color theme"}
    >
      {mounted ? isDark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" /> : <span className="block size-4" aria-hidden="true" />}
    </Toggle>
  );
}
