function oneLine(value: string) {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function encodeSubject(value: string) {
  const subject = oneLine(value);
  if (/^[\t\x20-\x7E]*$/.test(subject)) return subject;
  return `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
}

function chunkBase64(value: string) {
  return Buffer.from(value, "utf8")
    .toString("base64")
    .replace(/.{1,76}/g, "$&\r\n")
    .trim();
}

export function buildRawGmailMessage(input: {
  fromEmail: string;
  to: string;
  subject: string;
  text: string;
  html?: string;
}) {
  const boundary = `adega-${Date.now().toString(36)}`;
  const html =
    input.html ?? `<p>${input.text.replace(/\n/g, "<br/>")}</p>`;
  const lines = [
    `From: Adega GS <${oneLine(input.fromEmail)}>`,
    `To: ${oneLine(input.to)}`,
    `Subject: ${encodeSubject(input.subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    chunkBase64(input.text),
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    chunkBase64(html),
    `--${boundary}--`,
    "",
  ];

  return Buffer.from(lines.join("\r\n"), "utf8").toString("base64url");
}

export function describeGmailSendError(status: number, body: string) {
  if (
    body.includes("accessNotConfigured") ||
    body.includes("Gmail API has not been used")
  ) {
    return "Ative a Gmail API no projeto do Google Cloud e vincule a conta de novo.";
  }

  if (status === 403) {
    return "A conta Google ainda não autorizou o envio de e-mail. Em Preferências, clique em Liberar envio de e-mail.";
  }

  return `Falha ao enviar e-mail pelo Gmail (${status}).`;
}

export async function sendGmailMessage(input: {
  accessToken: string;
  fromEmail: string;
  to: string;
  subject: string;
  text: string;
  html?: string;
}) {
  const response = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        raw: buildRawGmailMessage(input),
      }),
    },
  );

  if (!response.ok) {
    const body = await response.text();
    console.error("[email] Gmail recusou o envio:", response.status, body);
    throw new Error(describeGmailSendError(response.status, body));
  }
}
