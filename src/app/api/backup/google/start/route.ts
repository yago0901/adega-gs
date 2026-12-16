import { randomBytes } from "crypto";
import { cookies } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";

import {
  buildGoogleAuthUrl,
  getGoogleOAuthConfig,
} from "@/lib/backup/google-oauth";
import { getServerAppUrl } from "@/lib/app-url";
import { requireBackupAccess } from "@/lib/permissions";

const STATE_COOKIE = "adega_google_backup_oauth_state";

export async function GET() {
  try {
    await requireBackupAccess();
    getGoogleOAuthConfig();

    const state = randomBytes(24).toString("hex");
    const cookieStore = await cookies();
    cookieStore.set(STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 10,
    });

    return NextResponse.redirect(buildGoogleAuthUrl(state));
  } catch (error) {
    unstable_rethrow(error);
    const message =
      error instanceof Error
        ? error.message
        : "Não foi possível iniciar o vínculo.";
    const base = getServerAppUrl() || "http://localhost:3000";
    const url = new URL("/dashboard/settings", base);
    url.searchParams.set("backup", "error");
    url.searchParams.set("message", message);
    return NextResponse.redirect(url);
  }
}
