"use client";

import { useEffect } from "react";

async function removeDevelopmentWorker() {
  const registration = await navigator.serviceWorker.getRegistration("/");
  const worker =
    registration?.active ?? registration?.waiting ?? registration?.installing;
  if (
    !registration ||
    worker?.scriptURL !== new URL("/sw.js", location.origin).href
  )
    return;

  const controlled =
    navigator.serviceWorker.controller?.scriptURL === worker.scriptURL;
  if (!(await registration.unregister())) return;
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((key) => key.startsWith("monitor-shell-"))
      .map((key) => caches.delete(key)),
  );
  // Unregistering does not detach the worker from an already open page.
  if (controlled) window.location.reload();
}

export default function RegisterSW() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    if (process.env.NODE_ENV !== "production") {
      void removeDevelopmentWorker().catch(console.error);
      return;
    }

    let controlled = !!navigator.serviceWorker.controller;
    function onControllerChange() {
      // The first install claims this page too. Only reload for updates.
      if (controlled) {
        navigator.serviceWorker.removeEventListener(
          "controllerchange",
          onControllerChange,
        );
        window.location.reload();
      }
      controlled = true;
    }
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      onControllerChange,
    );
    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .catch(console.error);
    return () =>
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        onControllerChange,
      );
  }, []);

  return null;
}
