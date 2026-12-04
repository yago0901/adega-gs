"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

const STORAGE_KEY = "adega-pos-toast";
const EVENT_NAME = "adega-pos-toast";
const MAX_AGE_MS = 15_000;
const VISIBLE_MS = 5_000;

export type PosToastPayload = {
  text: string;
  tone: "success" | "error";
  createdAt: number;
};

export function pushPosToast(
  text: string,
  tone: PosToastPayload["tone"] = "success",
) {
  const payload: PosToastPayload = {
    text,
    tone,
    createdAt: Date.now(),
  };

  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<PosToastPayload>(EVENT_NAME, { detail: payload }),
    );
  }
}

function readStoredToast(): PosToastPayload | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PosToastPayload;
    if (!parsed?.text || Date.now() - parsed.createdAt > MAX_AGE_MS) {
      sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function clearStoredToast() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Deve ficar no layout do dashboard (não na page do PDV).
 * revalidatePath remonta a page e apagaria o toast se ele vivesse lá.
 */
const subscribeNoop = () => () => {};

export function PosToastHost() {
  // Lê o toast salvo na montagem; nada é renderizado até o portal existir (cliente).
  const [toast, setToast] = useState<PosToastPayload | null>(readStoredToast);
  const portalTarget = useSyncExternalStore<HTMLElement | null>(
    subscribeNoop,
    () => document.body,
    () => null,
  );

  useEffect(() => {
    function onToast(event: Event) {
      const custom = event as CustomEvent<PosToastPayload>;
      if (custom.detail?.text) {
        setToast(custom.detail);
      }
    }

    function onStorage(event: StorageEvent) {
      if (event.key === STORAGE_KEY) {
        setToast(readStoredToast());
      }
    }

    // Fallback: se o evento disparar no meio de um remount, o storage ainda salva.
    const poll = window.setInterval(() => {
      const stored = readStoredToast();
      if (!stored) return;
      setToast((current) => {
        if (
          current &&
          current.createdAt === stored.createdAt &&
          current.text === stored.text
        ) {
          return current;
        }
        return stored;
      });
    }, 400);

    window.addEventListener(EVENT_NAME, onToast);
    window.addEventListener("storage", onStorage);

    return () => {
      window.clearInterval(poll);
      window.removeEventListener(EVENT_NAME, onToast);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;

    const timer = window.setTimeout(() => {
      clearStoredToast();
      setToast(null);
    }, VISIBLE_MS);

    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!portalTarget || !toast) return null;

  return createPortal(
    <div
      role={toast.tone === "error" ? "alert" : "status"}
      style={{
        position: "fixed",
        top: 20,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 2147483646,
        width: "min(92vw, 28rem)",
        borderRadius: 12,
        padding: "12px 16px",
        textAlign: "center",
        fontSize: 14,
        fontWeight: 600,
        color: "#fff",
        background: toast.tone === "error" ? "#dc2626" : "#059669",
        boxShadow: "0 25px 50px -12px rgba(0,0,0,0.35)",
        pointerEvents: "none",
      }}
    >
      {toast.text}
    </div>,
    portalTarget,
  );
}
