"use client";

import { useCallback } from "react";

import { MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";

import { Button } from "@/ui";

export const ThemeSwitcher = () => {
  const { setTheme, resolvedTheme } = useTheme();

  const toggleTheme = useCallback(() => {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  }, [setTheme, resolvedTheme]);

  return (
    <div className="flex flex-wrap items-center justify-center gap-2 md:flex-row">
      <Button
        variant="ghost"
        size="icon-lg"
        className="size-11 rounded-full text-brand-link"
        onClick={toggleTheme}
        aria-label="Toggle theme"
      >
        <SunIcon className="hidden [html.dark_&]:block" />
        <MoonIcon className="hidden [html.light_&]:block" />
        <span className="sr-only">Toggle theme</span>
      </Button>
    </div>
  );
};
