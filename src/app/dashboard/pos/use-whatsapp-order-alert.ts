"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";

import type { WhatsappDraftSignal } from "@/modules/pos/whatsapp-orders";

import { pushPosToast } from "./pos-toast";

const CHECK_INTERVAL_MS = 20_000;

/**
 * Pedidos já conhecidos nesta aba (id -> envio). Fica fora do componente porque
 * a página do PDV pode ser remontada, e aí o aviso tocaria de novo.
 */
let knownOrders: Map<string, string> | null = null;
let audioContext: AudioContext | null = null;

/** O navegador só libera som depois de um clique ou tecla na página. */
function unlockAudio() {
  try {
    audioContext ??= new AudioContext();
    if (audioContext.state === "suspended") void audioContext.resume();
  } catch {
    // Navegador sem suporte: o aviso na tela continua funcionando.
  }
}

function playAlert() {
  unlockAudio();
  if (!audioContext) return;

  const start = audioContext.currentTime + 0.05;
  [880, 1175, 880, 1175].forEach((frequency, index) => {
    const context = audioContext!;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const at = start + index * 0.22;

    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.4, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);

    oscillator.connect(gain).connect(context.destination);
    oscillator.start(at);
    oscillator.stop(at + 0.21);
  });
}

async function fetchOrders(): Promise<WhatsappDraftSignal[]> {
  const response = await fetch("/api/pos/whatsapp-orders", {
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Falha ao consultar pedidos do WhatsApp.");
  const data = (await response.json()) as { orders: WhatsappDraftSignal[] };
  return data.orders;
}

/** Toca e mostra um aviso quando chega (ou muda) um pedido do WhatsApp. */
export function useWhatsappOrderAlert(editingDraftId: string | null) {
  const router = useRouter();
  const { data: orders } = useQuery({
    queryKey: ["pos-whatsapp-orders"],
    queryFn: fetchOrders,
    refetchInterval: CHECK_INTERVAL_MS,
    refetchIntervalInBackground: true,
    staleTime: 0,
    retry: false,
  });

  useEffect(() => {
    window.addEventListener("pointerdown", unlockAudio);
    window.addEventListener("keydown", unlockAudio);
    return () => {
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
    };
  }, []);

  useEffect(() => {
    if (!orders) return;

    const previous = knownOrders;
    knownOrders = new Map(orders.map((order) => [order.id, order.sentAt]));
    if (!previous) return;

    const created = orders.filter((order) => !previous.has(order.id));
    const changed = orders.filter(
      (order) =>
        previous.has(order.id) && previous.get(order.id) !== order.sentAt,
    );
    if (created.length === 0 && changed.length === 0) return;

    playAlert();
    router.refresh();

    const nameOf = (order: WhatsappDraftSignal) =>
      order.customerName ?? "cliente";
    if (changed.some((order) => order.id === editingDraftId)) {
      pushPosToast(
        "O cliente alterou pelo WhatsApp o pedido que está aberto. Abra o rascunho de novo na aba Entregas.",
        "error",
      );
    } else if (created.length + changed.length > 1) {
      pushPosToast(
        `${created.length + changed.length} pedidos do WhatsApp aguardando na aba Entregas.`,
      );
    } else if (created.length === 1) {
      pushPosToast(`Novo pedido do WhatsApp: ${nameOf(created[0])}.`);
    } else {
      pushPosToast(`${nameOf(changed[0])} alterou o pedido pelo WhatsApp.`);
    }
  }, [orders, editingDraftId, router]);
}
