import { Button } from "@/components/ui/button";

/**
 * Card de backup no Google Drive. Por enquanto é apenas a interface:
 * os botões ficam desativados até a integração com o Google ser implementada.
 */
export function BackupCard() {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Backup no Google Drive
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Vincule uma conta Google para guardar cópias de segurança dos dados
            do sistema no seu Drive.
          </p>
        </div>

        <div className="rounded-full bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-600">
          Não vinculado
        </div>
      </div>

      <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-slate-500">Conta Google</dt>
          <dd className="mt-1 font-medium text-slate-900">—</dd>
        </div>
        <div>
          <dt className="text-slate-500">Último backup</dt>
          <dd className="mt-1 font-medium text-slate-900">—</dd>
        </div>
      </dl>

      <div className="mt-5 flex flex-wrap gap-3">
        <Button
          type="button"
          disabled
          className="bg-emerald-600 hover:bg-emerald-700"
        >
          Vincular conta Google
        </Button>
        <Button type="button" variant="outline" disabled>
          Fazer backup agora
        </Button>
      </div>

      <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        Integração em preparação: os botões serão liberados quando a conexão
        com o Google for configurada.
      </p>
    </section>
  );
}
