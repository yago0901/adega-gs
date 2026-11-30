import type { ReactNode } from "react";

import { PosToastHost } from "./pos/pos-toast";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PosToastHost />
      {children}
    </>
  );
}
