import { useEffect } from "react";

/** Puts .guny-theme on <body> while Mailcraft is open so portalled dialogs get its tokens. */
export function useGunyBodyTheme() {
  useEffect(() => {
    document.body.classList.add("guny-theme");
    return () => document.body.classList.remove("guny-theme");
  }, []);
}
