import nodemailer from "nodemailer";

export interface EmailSendRequest {
  to: string;
  subject: string;
  body: string;
  smtpConfig?: {
    host?: string;
    port?: number;
    secure?: boolean;
    user?: string;
    pass?: string;
    fromName?: string;
    fromEmail?: string;
  };
  gmailAccessToken?: string | null;
}

export interface SendDeliveryResult {
  delivered: boolean;
  provider: "gmail_api" | "smtp" | "whatsapp_cloud" | "draft_only";
  providerMessageId: string | null;
  error?: string;
}

export async function sendEmailViaConfiguredChannel(
  req: EmailSendRequest
): Promise<SendDeliveryResult> {
  if (req.gmailAccessToken) {
    try {
      const fromEmail = req.smtpConfig?.fromEmail || "me";
      const mimeMessage = [
        `From: ${fromEmail}`,
        `To: ${req.to}`,
        `Subject: ${req.subject}`,
        "MIME-Version: 1.0",
        "Content-Type: text/plain; charset=utf-8",
        "",
        req.body,
      ].join("\r\n");

      const encoded = Buffer.from(mimeMessage).toString("base64url");
      const res = await fetch(
        "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${req.gmailAccessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ raw: encoded }),
          signal: AbortSignal.timeout(12000),
        }
      );
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Gmail API ${res.status}: ${text.slice(0, 160)}`);
      }
      const data = (await res.json()) as { id?: string };
      return {
        delivered: true,
        provider: "gmail_api",
        providerMessageId: data.id || null,
      };
    } catch (err) {
      return {
        delivered: false,
        provider: "gmail_api",
        providerMessageId: null,
        error: err instanceof Error ? err.message : "Gmail send failed",
      };
    }
  }

  const host = req.smtpConfig?.host || process.env.SMTP_HOST;
  const user = req.smtpConfig?.user || process.env.SMTP_USER;
  const pass = req.smtpConfig?.pass || process.env.SMTP_PASS;

  if (host && user && pass) {
    try {
      const transporter = nodemailer.createTransport({
        host,
        port: Number(req.smtpConfig?.port || process.env.SMTP_PORT || 587),
        secure: Boolean(
          req.smtpConfig?.secure ?? process.env.SMTP_SECURE === "true"
        ),
        auth: { user, pass },
      });

      const info = await transporter.sendMail({
        from: `"${req.smtpConfig?.fromName || process.env.SMTP_FROM_NAME || "AgencyOS"}" <${
          req.smtpConfig?.fromEmail || process.env.SMTP_FROM_EMAIL || user
        }>`,
        to: req.to,
        subject: req.subject,
        text: req.body,
      });

      return {
        delivered: true,
        provider: "smtp",
        providerMessageId: info.messageId || null,
      };
    } catch (err) {
      return {
        delivered: false,
        provider: "smtp",
        providerMessageId: null,
        error: err instanceof Error ? err.message : "SMTP send failed",
      };
    }
  }

  return {
    delivered: false,
    provider: "draft_only",
    providerMessageId: null,
    error:
      "SMTP or Gmail OAuth credentials are not configured yet. Configure in Integrations to deliver live emails.",
  };
}

export async function sendWhatsAppTemplateOrText(input: {
  toPhone: string;
  body: string;
  accessToken?: string;
  phoneNumberId?: string;
}): Promise<SendDeliveryResult> {
  const token = input.accessToken || process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneId = input.phoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!token || !phoneId) {
    return {
      delivered: false,
      provider: "draft_only",
      providerMessageId: null,
      error:
        "WhatsApp Business Cloud API credentials are not configured yet. Use compliant click-to-chat or add credentials in Integrations.",
    };
  }

  try {
    const cleanPhone = input.toPhone.replace(/[^\d]/g, "");
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${phoneId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: cleanPhone,
          type: "text",
          text: { body: input.body },
        }),
        signal: AbortSignal.timeout(12000),
      }
    );
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`WhatsApp Cloud API ${res.status}: ${txt.slice(0, 160)}`);
    }
    const payload = (await res.json()) as {
      messages?: Array<{ id?: string }>;
    };
    return {
      delivered: true,
      provider: "whatsapp_cloud",
      providerMessageId: payload.messages?.[0]?.id || null,
    };
  } catch (err) {
    return {
      delivered: false,
      provider: "whatsapp_cloud",
      providerMessageId: null,
      error: err instanceof Error ? err.message : "WhatsApp delivery failed",
    };
  }
}
