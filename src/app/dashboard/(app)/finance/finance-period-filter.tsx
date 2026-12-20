"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type FinancePeriodFilterProps = {
  startDate: string;
  endDate: string;
  isRange: boolean;
  currentBusinessDate: string;
};

function shiftDate(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day + days));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function FinancePeriodFilter({
  startDate: initialStartDate,
  endDate: initialEndDate,
  isRange: initialIsRange,
  currentBusinessDate,
}: FinancePeriodFilterProps) {
  const router = useRouter();
  const [startDate, setStartDate] = useState(initialStartDate);
  const [endDate, setEndDate] = useState(initialEndDate);
  const [betweenDates, setBetweenDates] = useState(initialIsRange);

  function navigateTo(nextStart: string, nextEnd: string | null) {
    const params = new URLSearchParams();
    if (nextStart) params.set("startDate", nextStart);
    if (nextEnd) params.set("endDate", nextEnd);
    const query = params.toString();
    router.push(query ? `/dashboard/finance?${query}` : "/dashboard/finance");
  }

  function handleStartDateChange(value: string) {
    setStartDate(value);
    if (!value) return;
    if (betweenDates) {
      const effectiveEnd = endDate && endDate >= value ? endDate : value;
      setEndDate(effectiveEnd);
      navigateTo(value, effectiveEnd);
    } else {
      setEndDate(value);
      navigateTo(value, null);
    }
  }

  function handleEndDateChange(value: string) {
    setEndDate(value);
    if (!value || !startDate) return;
    navigateTo(startDate, value);
  }

  function handleToggleBetweenDates(checked: boolean) {
    setBetweenDates(checked);
    if (checked) {
      const effectiveEnd = endDate && endDate >= startDate ? endDate : startDate;
      setEndDate(effectiveEnd);
      navigateTo(startDate, effectiveEnd);
    } else {
      setEndDate(startDate);
      navigateTo(startDate, null);
    }
  }

  function applyPreset(nextStart: string, nextEnd: string | null) {
    setStartDate(nextStart);
    setEndDate(nextEnd ?? nextStart);
    setBetweenDates(Boolean(nextEnd && nextEnd !== nextStart));
    navigateTo(nextStart, nextEnd);
  }

  const yesterday = shiftDate(currentBusinessDate, -1);
  const sevenDaysAgo = shiftDate(currentBusinessDate, -6);

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <span>{betweenDates ? "De:" : "Expediente:"}</span>
          <input
            type="date"
            value={startDate}
            onChange={(event) => handleStartDateChange(event.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
        </label>

        {betweenDates && (
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <span>Até:</span>
            <input
              type="date"
              value={endDate}
              min={startDate}
              onChange={(event) => handleEndDateChange(event.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            />
          </label>
        )}

        <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100">
          <input
            type="checkbox"
            checked={betweenDates}
            onChange={(event) =>
              handleToggleBetweenDates(event.target.checked)
            }
            className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
          />
          <span>Entre datas</span>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
        <button
          type="button"
          onClick={() => applyPreset(currentBusinessDate, null)}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            !betweenDates && startDate === currentBusinessDate
              ? "bg-emerald-600 text-white"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          Expediente atual
        </button>
        <button
          type="button"
          onClick={() => applyPreset(yesterday, null)}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            !betweenDates && startDate === yesterday
              ? "bg-emerald-600 text-white"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          Ontem
        </button>
        <button
          type="button"
          onClick={() => applyPreset(sevenDaysAgo, currentBusinessDate)}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            betweenDates &&
            startDate === sevenDaysAgo &&
            endDate === currentBusinessDate
              ? "bg-emerald-600 text-white"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          Últimos 7 dias
        </button>
      </div>
    </div>
  );
}
