import { cookies } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";

import { getServerAppUrl } from "@/lib/app-url";
import {
  exchangeAuthorizationCode,
  getGoogleOAuthConfig,
} from "@/lib/backup/google-oauth";
import { requireBackupAccess } from "@/lib/permissions";
import { saveGoogleConnection } from "@/modules/backup/service";

const STATE_COOKIE = "adega_google_backup_oauth_state";

function settingsRedirect(params: Record<string, string>) {
  let appUrl: string;
  try {
    appUrl = getGoogleOAuthConfig().appUrl;
  } catch {
    appUrl = getServerAppUrl() || "http://localhost:3000";
  }
  const url = new URL("/dashboard/settings", appUrl);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return NextResponse.redirect(url);
}

export async function GET(request: Request) {
  try {
    const { session } = await requireBackupAccess();
    const { searchParams } = new URL(request.url);
    const code = searchParams.get("code");
    const state = searchParams.get("state");
    const oauthError = searchParams.get("error");

    if (oauthError) {
      return settingsRedirect({
        backup: "error",
        message: `Google negou o acesso: ${oauthError}`,
      });
    }

    const cookieStore = await cookies();
    const expectedState = cookieStore.get(STATE_COOKIE)?.value;
    cookieStore.delete(STATE_COOKIE);

    if (!code || !state || !expectedState || state !== expectedState) {
      return settingsRedirect({
        backup: "error",
        message: "Estado OAuth inválido. Tente vincular de novo.",
      });
    }

    const tokens = await exchangeAuthorizationCode(code);
    const connection = await saveGoogleConnection({
      tokens,
      userId: session.user.id,
    });

    return settingsRedirect({
      backup: "connected",
      email: connection.email,
      gmail: connection.gmailSend ? "1" : "0",
    });
  } catch (error) {
    unstable_rethrow(error);
    const message =
      error instanceof Error ? error.message : "Falha ao vincular Google.";
    return settingsRedirect({ backup: "error", message });
  }
}
