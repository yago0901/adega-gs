"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { requestPasswordReset } from "@/lib/auth-client";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const result = await requestPasswordReset({
        email: email.trim().toLowerCase(),
        redirectTo: `${window.location.origin}/reset-password`,
      });

      if (result.error) {
        setError(
          "Não foi possível enviar o e-mail. Confira o endereço e tente de novo.",
        );
        return;
      }

      setDone(true);
    } catch {
      setError("Não foi possível enviar o e-mail. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#101114] px-6 text-white">
      <section className="w-full max-w-md rounded-2xl border border-[#303238] bg-[#191a1f] p-8 shadow-2xl sm:p-10">
        <div className="mb-8">
          <h1 className="text-xl font-semibold">Esqueci a senha</h1>
          <p className="mt-2 text-sm text-gray-400">
            Informe o e-mail cadastrado. Se existir uma conta, enviaremos um
            link temporário para criar uma nova senha.
          </p>
        </div>

        {done ? (
          <div className="space-y-4">
            <p className="rounded-lg border border-emerald-900 bg-emerald-950/40 p-3 text-sm text-emerald-300">
              Se o e-mail estiver cadastrado, o link de redefinição já foi
              enviado. Confira a caixa de entrada e o spam.
            </p>
            <Link
              href="/"
              className="inline-flex text-sm font-semibold text-emerald-400 hover:underline"
            >
              ← Voltar ao login
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div>
              <label htmlFor="email" className="mb-2 block text-sm font-medium">
                E-mail
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="seu@email.com"
                autoComplete="email"
                required
                className="w-full rounded-lg border border-[#383a42] bg-[#111216] px-4 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
              />
            </div>

            {error ? (
              <p className="rounded-lg border border-red-900 bg-red-950/40 p-3 text-sm text-red-400">
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={loading}
              className="mt-1 rounded-lg bg-emerald-600 px-4 py-3 font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Enviando..." : "Enviar link"}
            </button>

            <Link
              href="/"
              className="text-center text-sm text-gray-400 hover:text-white"
            >
              ← Voltar ao login
            </Link>
          </form>
        )}
      </section>
    </main>
  );
}
