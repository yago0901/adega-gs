import "server-only";

import { sendGmailMessage } from "@/lib/backup/google-gmail";
import { getGoogleSendAccess } from "@/modules/backup/service";
import nodemailer from "nodemailer";

type SendEmailInput = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

function getSmtpConfig() {
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT || "587");
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const from =
    process.env.EMAIL_FROM?.trim() ||
    (user ? `Adega GS <${user}>` : undefined);

  if (!host || !user || !pass || !from) {
    return null;
  }

  return {
    host,
    port: Number.isFinite(port) ? port : 587,
    secure: process.env.SMTP_SECURE === "true" || port === 465,
    user,
    pass,
    from,
  };
}

async function sendWithSmtp(input: SendEmailInput) {
  const config = getSmtpConfig();
  if (!config) return false;

  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: {
      user: config.user,
      pass: config.pass,
    },
  });

  await transporter.sendMail({
    from: config.from,
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html ?? `<p>${input.text.replace(/\n/g, "<br/>")}</p>`,
  });

  return true;
}

async function sendWithResend(input: SendEmailInput) {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (!resendKey) return false;

  const from =
    process.env.EMAIL_FROM?.trim() || "Adega GS <onboarding@resend.dev>";

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [input.to],
      subject: input.subject,
      text: input.text,
      html: input.html ?? `<p>${input.text.replace(/\n/g, "<br/>")}</p>`,
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Falha ao enviar e-mail (${response.status}): ${body}`);
  }

  return true;
}

async function sendWithLinkedGmail(input: SendEmailInput) {
  const access = await getGoogleSendAccess();
  if (!access) return false;

  await sendGmailMessage({
    accessToken: access.accessToken,
    fromEmail: access.from,
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html,
  });

  return true;
}

/**
 * Ordem:
 * 1) Conta Google vinculada em Preferências (Gmail)
 * 2) SMTP
 * 3) Resend
 * 4) log no console (dev)
 */
export async function sendEmail(input: SendEmailInput): Promise<void> {
  try {
    if (await sendWithLinkedGmail(input)) return;
  } catch (error) {
    console.error(
      "[email] Falha no Gmail vinculado:",
      error instanceof Error ? error.message : error,
    );
  }

  if (await sendWithSmtp(input)) return;
  if (await sendWithResend(input)) return;

  console.info(
    "[email:dev] E-mail não enviado. Vincule a conta Google em Preferências ou configure SMTP_*.",
  );
  console.info(`[email:dev] Para: ${input.to}`);
  console.info(`[email:dev] Assunto: ${input.subject}`);
  console.info(`[email:dev] Conteúdo:\n${input.text}`);
}

export function isEmailConfigured() {
  return Boolean(getSmtpConfig() || process.env.RESEND_API_KEY?.trim());
}
