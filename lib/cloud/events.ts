"use client";

import { useEffect, useRef } from "react";

/** Signale qu'un élément du Cloud a changé (import, corbeille, étiquette…), pour rafraîchir la barre latérale. */
export function notifyCloudChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("cloud:changed"));
}

/** Appelle `callback` après chaque changement signalé, regroupé sur `delay` ms. */
export function useCloudChanged(callback: () => void, delay = 400) {
  const ref = useRef(callback);
  useEffect(() => {
    ref.current = callback;
  });
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onChange = () => {
      clearTimeout(timer);
      timer = setTimeout(() => ref.current(), delay);
    };
    window.addEventListener("cloud:changed", onChange);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("cloud:changed", onChange);
    };
  }, [delay]);
}
