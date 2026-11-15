export type Theme = "dark" | "light";

export const THEME_STORAGE_KEY = "super-tracker-theme";
const THEME_EVENT = "super-tracker-theme-change";

/**
 * Runs in <head> before first paint, so the saved theme is applied without a
 * flash. Dark is the default; only an explicit "light" choice changes it.
 */
export const themeInitScript = `try{if(localStorage.getItem("${THEME_STORAGE_KEY}")==="light")document.documentElement.classList.remove("dark")}catch(e){}`;

export const getTheme = (): Theme =>
  document.documentElement.classList.contains("dark") ? "dark" : "light";

export const setTheme = (theme: Theme) => {
  document.documentElement.classList.toggle("dark", theme === "dark");
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage can be blocked (private mode); the theme still applies for this visit.
  }
  window.dispatchEvent(new Event(THEME_EVENT));
};

export const subscribeToTheme = (onChange: () => void) => {
  window.addEventListener(THEME_EVENT, onChange);
  return () => window.removeEventListener(THEME_EVENT, onChange);
};
