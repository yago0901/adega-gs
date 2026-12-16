"use client";

import { useEffect, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import {
  disconnectGoogleBackupAction,
  getBackupStatusAction,
  runBackupNowAction,
} from "./backup-actions";

type BackupStatus = {
  configured: boolean;
  connected: boolean;
  emailReady: boolean;
  googleEmail: string | null;
  lastBackupAt: string | null;
  lastBackupFileName: string | null;
  lastBackupError: string | null;
  connectedAt: string | null;
};

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("pt-BR");
}

function GoogleLogo({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="18"
      height="18"
      aria-hidden
    >
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18A10.96 10.96 0 0 0 1 12c0 1.77.42 3.45 1.18 4.93l3.66-2.84z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function BackupCard({
  canManage,
  initialFeedback = "",
  initialError = "",
}: {
  canManage: boolean;
  initialFeedback?: string;
  initialError?: string;
}) {
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [feedback, setFeedback] = useState(initialFeedback);
  const [error, setError] = useState(initialError);
  const [loading, setLoading] = useState(canManage);
  const [isBackingUp, startBackup] = useTransition();
  const [isDisconnecting, startDisconnect] = useTransition();

  useEffect(() => {
    if (!canManage) return;

    let cancelled = false;
    (async () => {
      try {
        const next = await getBackupStatusAction();
        if (!cancelled) setStatus(next);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Não foi possível carregar o status do backup.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [canManage]);

  if (!canManage) {
    return null;
  }

  const connected = Boolean(status?.connected);
  const configured = Boolean(status?.configured);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Backup no Google Drive
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            A mesma conta Google guarda o backup e envia os e-mails do
            sistema, como a redefinição de senha. No backup, fica só o arquivo
            mais recente de cada mês.
          </p>
        </div>

        <div
          className={`rounded-full px-3 py-1.5 text-sm font-semibold ${
            connected
              ? "bg-emerald-100 text-emerald-800"
              : "bg-slate-100 text-slate-600"
          }`}
        >
          {loading ? "…" : connected ? "Vinculado" : "Não vinculado"}
        </div>
      </div>

      <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-slate-500">Conta Google</dt>
          <dd className="mt-1 font-medium text-slate-900">
            {status?.googleEmail ?? "—"}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">E-mail do sistema</dt>
          <dd className="mt-1 font-medium text-slate-900">
            {status?.emailReady ? "Liberado nesta conta" : "Ainda não liberado"}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Último backup</dt>
          <dd className="mt-1 font-medium text-slate-900">
            {formatDate(status?.lastBackupAt ?? null)}
            {status?.lastBackupFileName ? (
              <span className="mt-1 block text-xs font-normal text-slate-500">
                {status.lastBackupFileName}
              </span>
            ) : null}
          </dd>
        </div>
      </dl>

      {status?.lastBackupError ? (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          Último erro: {status.lastBackupError}
        </p>
      ) : null}

      {feedback ? (
        <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {feedback}
        </p>
      ) : null}

      {error ? (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}

      {connected && status && !status.emailReady ? (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          O vínculo atual só cobre o backup. Ative a Gmail API no Google Cloud
          e clique em Liberar envio de e-mail para autorizar de novo.
        </p>
      ) : null}

      {!configured ? (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Falta configurar <code>GOOGLE_CLIENT_ID</code> e{" "}
          <code>GOOGLE_CLIENT_SECRET</code> no ambiente.
        </p>
      ) : null}

      <div className="mt-5 flex flex-wrap gap-3">
        {configured && !loading && !connected ? (
          <Button
            asChild
            variant="outline"
            className="border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
          >
            <a
              href="/api/backup/google/start"
              className="inline-flex items-center gap-2"
            >
              <GoogleLogo />
              Vincular conta Google
            </a>
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            className="border-slate-300 bg-white text-slate-800"
            disabled
          >
            <span className="inline-flex items-center gap-2">
              <GoogleLogo />
              Vincular conta Google
            </span>
          </Button>
        )}

        {connected && status && !status.emailReady ? (
          <Button
            asChild
            className="bg-emerald-600 hover:bg-emerald-700"
          >
            <a href="/api/backup/google/start">Liberar envio de e-mail</a>
          </Button>
        ) : null}

        {connected ? (
          <>
            <Button
              type="button"
              className="bg-emerald-600 hover:bg-emerald-700"
              disabled={isBackingUp || loading}
              onClick={() => {
                setFeedback("");
                setError("");
                startBackup(async () => {
                  try {
                    const result = await runBackupNowAction();
                    setFeedback(
                      `Backup enviado: ${result.fileName}` +
                        (result.pruned > 0
                          ? ` (${result.pruned} antigo(s) removido(s)).`
                          : "."),
                    );
                    setStatus(await getBackupStatusAction());
                  } catch (err) {
                    setError(
                      err instanceof Error
                        ? err.message
                        : "Falha ao fazer o backup.",
                    );
                  }
                });
              }}
            >
              {isBackingUp ? "Enviando backup..." : "Fazer backup agora"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isDisconnecting || isBackingUp}
              onClick={() => {
                setFeedback("");
                setError("");
                startDisconnect(async () => {
                  try {
                    await disconnectGoogleBackupAction();
                    setStatus(await getBackupStatusAction());
                    setFeedback("Conta Google desvinculada.");
                  } catch (err) {
                    setError(
                      err instanceof Error
                        ? err.message
                        : "Falha ao desvincular.",
                    );
                  }
                });
              }}
            >
              {isDisconnecting ? "Desvinculando..." : "Desvincular conta"}
            </Button>
          </>
        ) : null}
      </div>
    </section>
  );
}
