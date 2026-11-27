"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import type { ListQueryInput } from "@/lib/list-query";
import {
  getDashboardSummary,
  listDashboardLowStock,
  listDashboardPendingDeliveries,
  listDashboardTodaySales,
} from "@/modules/dashboard/queries";

async function requireDashboardSession() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect("/");
  }

  return session;
}

export async function getDashboardSummaryAction() {
  await requireDashboardSession();
  return getDashboardSummary();
}

export async function listDashboardLowStockAction(input: ListQueryInput = {}) {
  await requireDashboardSession();
  return listDashboardLowStock(input);
}

export async function listDashboardPendingDeliveriesAction(
  input: ListQueryInput = {},
) {
  await requireDashboardSession();
  return listDashboardPendingDeliveries(input);
}

export async function listDashboardTodaySalesAction(
  input: ListQueryInput = {},
) {
  await requireDashboardSession();
  return listDashboardTodaySales(input);
}
