export type DashboardMenuItem = {
  label: string;
  href: string;
  icon: string;
};

export const DASHBOARD_MENU: DashboardMenuItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: "⌂" },
  { label: "Frente de caixa", href: "/dashboard/pos", icon: "▣" },
  { label: "Produtos", href: "/dashboard/products", icon: "▤" },
  { label: "Clientes", href: "/dashboard/clients", icon: "◇" },
  { label: "Estoque", href: "/dashboard/stock", icon: "▦" },
  { label: "Funcionários", href: "/dashboard/employees", icon: "◎" },
  { label: "Fiados", href: "/dashboard/fiados", icon: "▧" },
  { label: "Financeiro", href: "/dashboard/finance", icon: "◈" },
  { label: "Motoboys", href: "/dashboard/motoboys", icon: "⬡" },
  { label: "Histórico", href: "/dashboard/history", icon: "◷" },
];

const MODULE_BY_HREF: Record<string, string> = {
  "/dashboard/pos": "POS",
  "/dashboard/products": "PRODUCTS",
  "/dashboard/clients": "CUSTOMERS",
  "/dashboard/stock": "STOCK",
  "/dashboard/employees": "EMPLOYEES",
  "/dashboard/fiados": "FIADOS",
  "/dashboard/finance": "FINANCE",
  "/dashboard/motoboys": "MOTOBOYS",
  "/dashboard/history": "HISTORY",
};

export function filterDashboardMenu(input: {
  role: string;
  accesses: { module: string }[];
}): DashboardMenuItem[] {
  const { role, accesses } = input;

  return DASHBOARD_MENU.filter((item) => {
    if (role === "ADMIN") return true;

    if (item.href === "/dashboard") {
      return accesses.length > 1;
    }

    const requiredModule = MODULE_BY_HREF[item.href];
    if (!requiredModule) return false;

    return accesses.some((access) => access.module === requiredModule);
  });
}
