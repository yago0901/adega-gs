const NOMENCLATURE_EXAMPLES = [
  {
    kind: "Lata",
    example: "Coca-Cola Lata 350 ml",
    rule: "Estoque da lata",
  },
  {
    kind: "Garrafa",
    example: "Coca-Cola 2L",
    rule: "Estoque da garrafa",
  },
  {
    kind: "Retornável",
    example: "Coca-Cola Retornável 2L",
    rule: "Estoque da garrafa",
  },
  {
    kind: "Long neck",
    example: "Heineken Long Neck",
    rule: "Estoque da garrafa",
  },
  {
    kind: "Fardo",
    example: "Skol Fardo 350ml",
    rule: "Fator e a lata que nasce dele",
  },
  {
    kind: "Pacote",
    example: "Pacote de copo",
    rule: "Fator de unidades",
  },
  {
    kind: "Solto",
    example: "Marlboro Gold solto",
    rule: "Estoque da unidade",
  },
  {
    kind: "Dose",
    example: "Dose Ballantine's",
    rule: "Insumo e ml",
  },
  {
    kind: "Combo",
    example: "Combo Red Bull",
    rule: "Itens e quantidades",
  },
] as const;

type ProductNomenclatureGuideProps = {
  compact?: boolean;
};

export function ProductNomenclatureGuide({
  compact = false,
}: ProductNomenclatureGuideProps) {
  return (
    <section
      className={`rounded-xl border border-amber-200 bg-amber-50/80 ${
        compact ? "p-3" : "p-4"
      }`}
    >
      <h2
        className={`font-semibold text-amber-950 ${
          compact ? "text-xs" : "text-sm"
        }`}
      >
        Padrão de nomenclatura
      </h2>
      {!compact ? (
        <p className="mt-1 text-xs text-amber-900/80">
          Ajuste o nome e os vínculos de estoque antes de liberar para venda.
        </p>
      ) : null}

      <div
        className={`overflow-hidden rounded-lg border border-amber-200 bg-white ${
          compact ? "mt-2" : "mt-3"
        }`}
      >
        <table className="w-full text-left text-[11px]">
          <thead className="bg-amber-100/70 text-amber-950">
            <tr>
              <th className="px-2 py-1.5 font-semibold">Tipo</th>
              <th className="px-2 py-1.5 font-semibold">Exemplo</th>
              {!compact ? (
                <th className="px-2 py-1.5 font-semibold">O que conferir</th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {NOMENCLATURE_EXAMPLES.map((row) => (
              <tr key={row.kind} className="border-t border-amber-100">
                <td className="px-2 py-1.5 font-medium text-slate-800">
                  {row.kind}
                </td>
                <td className="px-2 py-1.5 text-slate-700">
                  <span className="block">{row.example}</span>
                  {compact ? (
                    <span className="mt-0.5 block text-[10px] text-slate-500">
                      {row.rule}
                    </span>
                  ) : null}
                </td>
                {!compact ? (
                  <td className="px-2 py-1.5 text-slate-500">{row.rule}</td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
