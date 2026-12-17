import Link from "next/link";
import type { ReactNode } from "react";

export function PublicPage({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="min-h-screen bg-[#101114] px-6 py-12 text-white">
      <article className="mx-auto w-full max-w-3xl">
        <Link
          href="/"
          className="inline-flex items-center gap-3 text-sm text-gray-400 transition hover:text-white"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-600 text-sm font-extrabold text-white">
            AG
          </span>
          Adega GS
        </Link>

        <h1 className="mt-8 text-3xl font-bold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-gray-500">
          Atualizado em 16 de dezembro de 2026
        </p>

        <div className="mt-8 space-y-8 text-sm leading-7 text-gray-300">
          {children}
        </div>

        <footer className="mt-12 flex flex-wrap gap-x-5 gap-y-2 border-t border-[#303238] pt-6 text-sm">
          <Link
            href="/privacy-policy"
            className="text-emerald-400 hover:underline"
          >
            Política de privacidade
          </Link>
          <Link
            href="/public-services"
            className="text-emerald-400 hover:underline"
          >
            Serviços
          </Link>
          <Link href="/" className="text-gray-400 hover:underline">
            Entrar
          </Link>
        </footer>
      </article>
    </main>
  );
}

export function PublicSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold text-white">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}
