"use client";

import { useSyncExternalStore } from "react";
import { getTheme, setTheme, subscribeToTheme, type Theme } from "@/lib/theme";

// The server can't know the saved theme, so it renders the default.
const getServerTheme = (): Theme => "dark";

export const useTheme = () => {
  const theme = useSyncExternalStore(subscribeToTheme, getTheme, getServerTheme);
  return { theme, setTheme };
};
