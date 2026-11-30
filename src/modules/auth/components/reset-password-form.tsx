"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { resetPassword } from "@/lib/auth-client";

export function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const tokenError = searchParams.get("error");

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const invalidToken = !token || tokenError === "INVALID_TOKEN";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (password.length < 8) {
      setError("A senha precisa ter no mínimo 8 caracteres.");
      return;
    }

    if (password !== confirm) {
      setError("As senhas não coincidem.");
      return;
    }

    if (!token) {
      setError("Link inválido ou expirado.");
      return;
    }

    setLoading(true);

    try {
      const result = await resetPassword({
        newPassword: password,
        token,
      });

      if (result.error) {
        setError(
          result.error.message ||
            "Não foi possível redefinir a senha. Solicite um novo link.",
        );
        return;
      }

      router.replace("/?reset=ok");
      router.refresh();
    } catch {
      setError("Não foi possível redefinir a senha. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#101114] px-6 text-white">
      <section className="w-full max-w-md rounded-2xl border border-[#303238] bg-[#191a1f] p-8 shadow-2xl sm:p-10">
        <div className="mb-8">
          <h1 className="text-xl font-semibold">Nova senha</h1>
          <p className="mt-2 text-sm text-gray-400">
            Defina uma senha nova para acessar o Adega GS.
          </p>
        </div>

        {invalidToken ? (
          <div className="space-y-4">
            <p className="rounded-lg border border-red-900 bg-red-950/40 p-3 text-sm text-red-400">
              Este link é inválido ou já expirou. Solicite um novo na tela de
              esqueci a senha.
            </p>
            <Link
              href="/forgot-password"
              className="inline-flex text-sm font-semibold text-emerald-400 hover:underline"
            >
              Solicitar novo link
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div>
              <label
                htmlFor="password"
                className="mb-2 block text-sm font-medium"
              >
                Nova senha
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Mínimo 8 caracteres"
                autoComplete="new-password"
                required
                minLength={8}
                className="w-full rounded-lg border border-[#383a42] bg-[#111216] px-4 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label
                htmlFor="confirm"
                className="mb-2 block text-sm font-medium"
              >
                Confirmar senha
              </label>
              <input
                id="confirm"
                type="password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                placeholder="Repita a senha"
                autoComplete="new-password"
                required
                minLength={8}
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
              {loading ? "Salvando..." : "Salvar nova senha"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
