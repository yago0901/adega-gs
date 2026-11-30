import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { username } from "better-auth/plugins";
import { getServerAppUrl } from "./app-url";
import { sendEmail } from "./email";
import { prisma } from "./prisma";

const baseURL = getServerAppUrl();

export const auth = betterAuth({
  ...(baseURL ? { baseURL } : {}),
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    resetPasswordTokenExpiresIn: 60 * 30,
    sendResetPassword: async ({ user, url }) => {
      void sendEmail({
        to: user.email,
        subject: "Redefinir senha — Adega GS",
        text: [
          `Olá, ${user.name}.`,
          "",
          "Recebemos um pedido para redefinir a senha da sua conta no Adega GS.",
          "Acesse o link abaixo (válido por 30 minutos):",
          "",
          url,
          "",
          "Se você não solicitou isso, ignore este e-mail.",
        ].join("\n"),
        html: `
          <p>Olá, <strong>${user.name}</strong>.</p>
          <p>Recebemos um pedido para redefinir a senha da sua conta no Adega GS.</p>
          <p><a href="${url}">Clique aqui para criar uma nova senha</a></p>
          <p>O link vale por 30 minutos. Se você não solicitou isso, ignore este e-mail.</p>
        `,
      });
    },
  },
  session: {
    expiresIn: 60 * 60 * 12,
    updateAge: 60 * 60,
  },
  plugins: [
    username({
      minUsernameLength: 3,
      maxUsernameLength: 30,
      immutableUsername: true,
    }),
  ],
});
