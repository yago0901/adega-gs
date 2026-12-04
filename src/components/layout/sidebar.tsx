"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

type MenuItem = {
  href: string;
  label: string;
  icon: string;
};

type SidebarProps = {
  menu: MenuItem[];
};

function NavLinks({
  menu,
  pathname,
  onNavigate,
}: {
  menu: MenuItem[];
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <>
      <nav className="flex-1 space-y-1 p-4">
        <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
          Menu principal
        </p>

        {menu.map((item) => {
          const active =
            pathname === item.href ||
            (item.href !== "/dashboard" &&
              pathname.startsWith(`${item.href}/`));

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium transition ${
                active
                  ? "bg-emerald-50 text-emerald-700"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <span className="w-5 text-center text-base leading-none">
                {item.icon}
              </span>
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="space-y-3 border-t border-slate-200 p-4">
        <Link
          href="/dashboard/settings"
          onClick={onNavigate}
          className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium transition ${
            pathname === "/dashboard/settings" ||
            pathname.startsWith("/dashboard/settings/")
              ? "bg-emerald-50 text-emerald-700"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <span className="w-5 text-center text-base leading-none">⚙</span>
          Preferências
        </Link>

        <div>
          <p className="text-xs text-slate-400">Sistema</p>
          <p className="mt-1 text-sm font-medium text-slate-900">Adega GS</p>
          <p className="text-xs text-slate-500">Operação e gestão</p>
        </div>
      </div>
    </>
  );
}

export function Sidebar({ menu }: SidebarProps) {
  const pathname = usePathname();
  // O menu fica aberto apenas na rota em que foi aberto; ao navegar, fecha sozinho.
  const [openedAtPath, setOpenedAtPath] = useState<string | null>(null);
  const open = openedAtPath === pathname;

  function setOpen(value: boolean) {
    setOpenedAtPath(value ? pathname : null);
  }

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-label="Abrir menu"
        onClick={() => setOpen(true)}
        className="fixed left-4 top-4 z-30 flex h-10 w-10 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-800 shadow-lg lg:hidden"
      >
        <span className="text-lg leading-none">☰</span>
      </button>

      {open ? (
        <button
          type="button"
          aria-label="Fechar menu"
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setOpen(false)}
        />
      ) : null}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 ${
          open ? "translate-x-0" : "max-lg:-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-5">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              ADEGA <span className="text-emerald-600">GS</span>
            </h1>
            <p className="mt-1 text-xs text-slate-500">Gestão e operação</p>
          </div>
          <button
            type="button"
            aria-label="Fechar menu"
            onClick={() => setOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-2xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 lg:hidden"
          >
            ✕
          </button>
        </div>

        <NavLinks
          menu={menu}
          pathname={pathname}
          onNavigate={() => setOpen(false)}
        />
      </aside>
    </>
  );
}
