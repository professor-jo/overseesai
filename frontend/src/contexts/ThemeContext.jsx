import { createContext, useContext, useEffect, useState } from "react";

const ThemeContext = createContext({ isDark: false, toggle: () => {} });

export function ThemeProvider({ children }) {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle("light", !isDark);
    document.body.classList.toggle("light", !isDark);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", isDark ? "#0f1623" : "#E8F4F8");
  }, [isDark]);

  return (
    <ThemeContext.Provider value={{ isDark, toggle: () => setIsDark((d) => !d) }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);

export const useIsDarkMode = () => {
  const { isDark } = useContext(ThemeContext);
  return isDark;
};
