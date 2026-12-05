import { useEffect } from "react";

/** Puts .agentwebsky-theme on <body> while the app is open so dialogs (portaled to body) keep the app's tokens. */
export function useAwsBodyTheme() {
  useEffect(() => {
    document.body.classList.add("agentwebsky-theme");
    return () => document.body.classList.remove("agentwebsky-theme");
  }, []);
}