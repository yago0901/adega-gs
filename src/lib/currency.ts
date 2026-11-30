const moneyFormatter = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatCents(cents: number): string {
  return moneyFormatter.format(cents / 100);
}

export function reaisToCents(
  reais: number | null | undefined,
): number | null {
  if (reais == null || Number.isNaN(reais)) {
    return null;
  }

  return Math.round(reais * 100);
}

export function centsToReais(
  cents: number | null | undefined,
): number | null {
  if (cents == null || Number.isNaN(cents)) {
    return null;
  }

  return cents / 100;
}

export function centsToDecimalString(
  cents: number | null | undefined,
): string {
  if (cents == null || Number.isNaN(cents)) {
    return "";
  }

  return (cents / 100).toFixed(2);
}

export function decimalStringToCents(
  value: string | null | undefined,
): number | null {
  if (value == null) {
    return null;
  }

  const normalized = value.trim().replace(",", ".");

  if (!normalized) {
    return null;
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return null;
  }

  const [integer, decimal = ""] = normalized.split(".");

  return Number(integer) * 100 + Number(decimal.padEnd(2, "0"));
}

export function digitsToCents(
  digits: string,
  allowZero = false,
): number | null {
  if (!digits) {
    return null;
  }

  const cents = Number(digits);

  if (!Number.isFinite(cents)) {
    return null;
  }

  if (cents === 0 && !allowZero) {
    return null;
  }

  return cents;
}
