import { getServerAppUrl } from "@/lib/app-url";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";

export const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";

const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/drive.file",
  GMAIL_SEND_SCOPE,
].join(" ");

export function grantsGmailSend(scope: string | null | undefined) {
  return (scope ?? "").split(/\s+/).includes(GMAIL_SEND_SCOPE);
}

export function getGoogleOAuthConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const appUrl = getServerAppUrl();

  if (!clientId || !clientSecret) {
    throw new Error(
      "Configure GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET no ambiente.",
    );
  }

  if (!appUrl) {
    throw new Error("Configure BETTER_AUTH_URL (URL pública do app).");
  }

  return {
    clientId,
    clientSecret,
    redirectUri: `${appUrl}/api/backup/google/callback`,
    appUrl,
  };
}

export function buildGoogleAuthUrl(state: string): string {
  const { clientId, redirectUri } = getGoogleOAuthConfig();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPES,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

export type GoogleTokenResponse = {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  token_type: string;
};

export async function exchangeAuthorizationCode(
  code: string,
): Promise<GoogleTokenResponse> {
  const { clientId, clientSecret, redirectUri } = getGoogleOAuthConfig();
  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });

  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Falha ao trocar código do Google: ${text}`);
  }

  return (await response.json()) as GoogleTokenResponse;
}

export async function refreshAccessToken(
  refreshToken: string,
): Promise<GoogleTokenResponse> {
  const { clientId, clientSecret } = getGoogleOAuthConfig();
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });

  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Falha ao renovar token do Google: ${text}`);
  }

  return (await response.json()) as GoogleTokenResponse;
}

export async function resolveGrantedScopes(
  tokens: GoogleTokenResponse,
): Promise<string | null> {
  if (tokens.scope) return tokens.scope;

  const response = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(tokens.access_token)}`,
  );

  if (!response.ok) return null;

  const data = (await response.json()) as { scope?: string };
  return data.scope ?? null;
}

export async function fetchGoogleEmail(accessToken: string): Promise<string> {
  const response = await fetch(
    "https://www.googleapis.com/oauth2/v2/userinfo",
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );

  if (!response.ok) {
    throw new Error("Não foi possível ler o e-mail da conta Google.");
  }

  const data = (await response.json()) as { email?: string };
  if (!data.email) {
    throw new Error("A conta Google não retornou e-mail.");
  }

  return data.email;
}
