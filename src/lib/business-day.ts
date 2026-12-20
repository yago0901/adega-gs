export const BUSINESS_DAY_CUTOFF_HOUR = 6;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function shiftDateString(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day + days));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatBusinessDateBr(dateStr: string): string {
  const [year, month, day] = dateStr.split("-");
  if (!year || !month || !day) return dateStr;
  return `${day}/${month}/${year}`;
}

export function getCurrentBusinessDate(now = new Date()): string {
  const calendarDate = now.toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
  const hourStr = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    hour12: false,
  }).format(now);
  const hour = Number(hourStr) % 24;

  if (hour < BUSINESS_DAY_CUTOFF_HOUR) {
    return shiftDateString(calendarDate, -1);
  }

  return calendarDate;
}

export function normalizeDateInput(value: string | undefined | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return DATE_PATTERN.test(trimmed) ? trimmed : null;
}

export type BusinessDayRange = {
  start: Date;
  end: Date;
  startDate: string;
  endDate: string;
  isRange: boolean;
  isCurrentBusinessDay: boolean;
  label: string;
};

export function getBusinessDayRange(
  rawStartDate?: string | null,
  rawEndDate?: string | null,
  now = new Date(),
): BusinessDayRange {
  const currentBusinessDate = getCurrentBusinessDate(now);
  const parsedStart = normalizeDateInput(rawStartDate) ?? currentBusinessDate;
  const parsedEnd = normalizeDateInput(rawEndDate);

  let startDate = parsedStart;
  let endDate = parsedEnd ?? parsedStart;

  if (endDate < startDate) {
    const tmp = startDate;
    startDate = endDate;
    endDate = tmp;
  }

  const cutoff = String(BUSINESS_DAY_CUTOFF_HOUR).padStart(2, "0");
  const start = new Date(`${startDate}T${cutoff}:00:00-03:00`);
  const end = new Date(`${shiftDateString(endDate, 1)}T${cutoff}:00:00-03:00`);

  const isRange = startDate !== endDate;
  const isCurrentBusinessDay = !isRange && startDate === currentBusinessDate;
  const label = isRange
    ? `${formatBusinessDateBr(startDate)} a ${formatBusinessDateBr(endDate)} (06:00 às 05:59)`
    : `${formatBusinessDateBr(startDate)} (06:00 às 05:59)`;

  return {
    start,
    end,
    startDate,
    endDate,
    isRange,
    isCurrentBusinessDay,
    label,
  };
}
