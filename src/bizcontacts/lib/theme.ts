import { useEffect } from "react";

/** Puts .bizcontacts-theme on <body> while the app is open so dialogs (portaled to body) keep the app's tokens. */
export function useBizBodyTheme() {
  useEffect(() => {
    document.body.classList.add("bizcontacts-theme");
    return () => document.body.classList.remove("bizcontacts-theme");
  }, []);
}
