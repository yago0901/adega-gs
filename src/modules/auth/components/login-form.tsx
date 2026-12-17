"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PasswordInput } from "@/components/ui/password-input";
import { signIn } from "@/lib/auth-client";
import { getPostLoginPath } from "@/app/login/actions";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const resetOk = searchParams.get("reset") === "ok";

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setLoading(true);

    try {
      const result = await signIn.username({
        username,
        password,
      });

      if (result.error) {
        setError("Nome de usuário ou senha inválidos.");
        return;
      }

      const destination = await getPostLoginPath();

      router.replace(destination);
      router.refresh();
    } catch {
      setError("Não foi possível realizar o login. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#101114] px-6 text-white">
      <section className="w-full max-w-md rounded-2xl border border-[#303238] bg-[#191a1f] p-8 shadow-2xl sm:p-10">
        <div className="mb-10 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-emerald-600 text-xl font-extrabold text-white">
            AG
          </div>

          <h1 className="mt-4 text-2xl font-bold tracking-[3px]">ADEGA GS</h1>

          <p className="mt-1 text-sm text-gray-400">Sistema de gestão</p>
        </div>

        <div className="mb-7">
          <h2 className="text-xl font-semibold">Bem-vindo de volta</h2>
          <p className="mt-2 text-sm text-gray-400">
            Entre com suas credenciais para continuar.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label htmlFor="username" className="mb-2 block text-sm font-medium">
              Nome de usuário
            </label>
            <input
              id="username"
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="Digite seu usuário"
              autoComplete="username"
              required
              className="w-full rounded-lg border border-[#383a42] bg-[#111216] px-4 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <label htmlFor="password" className="block text-sm font-medium">
                Senha
              </label>
            </div>
            <PasswordInput
              id="password"
              unstyled
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Digite sua senha"
              autoComplete="current-password"
              required
              buttonClassName="text-gray-400 hover:text-white"
              className="w-full rounded-lg border border-[#383a42] bg-[#111216] px-4 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
            />
          </div>
          <Link
            href="/forgot-password"
            className="text-xs font-medium text-emerald-400 hover:underline"
          >
            Esqueci a senha
          </Link>

          {resetOk ? (
            <p className="rounded-lg border border-emerald-900 bg-emerald-950/40 p-3 text-sm text-emerald-300">
              Senha atualizada. Entre com a nova senha.
            </p>
          ) : null}

          {error && (
            <p className="rounded-lg border border-red-900 bg-red-950/40 p-3 text-sm text-red-400">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-3 rounded-lg bg-emerald-600 px-4 py-3 font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Entrando..." : "Entrar"}
          </button>
        </form>

        <p className="mt-8 text-center text-xs text-gray-500">
          Acesso restrito aos funcionários.
        </p>
        <p className="mt-3 flex justify-center gap-4 text-xs">
          <Link
            href="/privacy-policy"
            className="text-gray-500 transition hover:text-emerald-400"
          >
            Privacidade
          </Link>
          <Link
            href="/public-services"
            className="text-gray-500 transition hover:text-emerald-400"
          >
            Serviços
          </Link>
        </p>
      </section>
    </main>
  );
}
