/**
 * Better Auth exige URL absoluta válida (com protocolo).
 * Na Vercel às vezes colocam só o host — normalizamos aqui.
 */
export function resolveAppUrl(
  raw?: string | null,
): string | undefined {
  const value = (raw ?? "").trim();
  if (!value) return undefined;

  const withProtocol = /^https?:\/\//i.test(value)
    ? value
    : `https://${value}`;

  try {
    return new URL(withProtocol).origin;
  } catch {
    return undefined;
  }
}

export function getServerAppUrl(): string | undefined {
  return resolveAppUrl(
    process.env.BETTER_AUTH_URL ||
      process.env.NEXT_PUBLIC_BETTER_AUTH_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      (process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : undefined),
  );
}

export function getClientAppUrl(): string | undefined {
  return resolveAppUrl(
    process.env.NEXT_PUBLIC_BETTER_AUTH_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.BETTER_AUTH_URL,
  );
}
