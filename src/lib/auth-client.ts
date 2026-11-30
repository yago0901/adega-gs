import { createAuthClient } from "better-auth/react";
import { usernameClient } from "better-auth/client/plugins";
import { getClientAppUrl } from "./app-url";

const baseURL = getClientAppUrl();

export const authClient = createAuthClient({
  ...(baseURL ? { baseURL } : {}),
  plugins: [usernameClient()],
});

export const {
  signIn,
  signOut,
  useSession,
  changePassword,
  requestPasswordReset,
  resetPassword,
} = authClient;
