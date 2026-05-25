import { useEffect } from "react";

export function useDarkPageTheme() {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("ol-marketing");
    return () => {
      root.classList.remove("ol-marketing");
    };
  }, []);
}
