import type { ConsentStatus } from "@/types/agencyos";

export interface TelephonyDispatchInput {
  provider: "exotel" | "twilio" | "human_sdr" | "ai_simulator";
  toPhone: string;
  consentStatus: ConsentStatus;
  dndStatus: string;
  agencyName: string;
  callbackUrl?: string;
  credentials?: Record<string, string>;
}

export interface TelephonyDispatchResult {
  initiated: boolean;
  blockedReason?: string;
  externalCallSid: string | null;
  status: "queued" | "in_progress" | "blocked_no_consent" | "failed";
  disclosureScript: string;
}

export function isConsentEligibleForAutomatedCall(
  consentStatus: ConsentStatus,
  dndStatus: string
): { allowed: boolean; reason?: string } {
  if (consentStatus === "opted_out" || consentStatus === "dnd_blocked") {
    return {
      allowed: false,
      reason: `Blocked by compliance gate: lead status is ${consentStatus}.`,
    };
  }
  if (dndStatus === "dnd_registered" && consentStatus !== "opted_in" && consentStatus !== "callback_requested") {
    return {
      allowed: false,
      reason: "Blocked by India TRAI/DND check: number is DND registered without explicit opt-in.",
    };
  }
  if (consentStatus !== "opted_in" && consentStatus !== "callback_requested") {
    return {
      allowed: false,
      reason:
        "Consent gate: automated qualification calls require explicit opt-in or callback request.",
    };
  }
  return { allowed: true };
}

export const QUALIFICATION_SCRIPT_QUESTIONS = [
  "What type of business do you operate?",
  "Are you currently looking for website development, social media marketing, or business automation?",
  "Do you already have an existing website?",
  "What is the main improvement you are looking for?",
  "Do you have an estimated budget range?",
  "When would you ideally like to start?",
  "Are you the person responsible for making this decision?",
];

export async function dispatchConsentCall(
  input: TelephonyDispatchInput
): Promise<TelephonyDispatchResult> {
  const disclosureScript = `Hello, this is the virtual assistant calling on behalf of ${input.agencyName}. You recently expressed interest in our services. Is this a convenient time for a quick conversation?`;

  const gate = isConsentEligibleForAutomatedCall(input.consentStatus, input.dndStatus);
  if (!gate.allowed && input.provider !== "human_sdr") {
    return {
      initiated: false,
      blockedReason: gate.reason,
      externalCallSid: null,
      status: "blocked_no_consent",
      disclosureScript,
    };
  }

  if (input.provider === "ai_simulator" || input.provider === "human_sdr") {
    return {
      initiated: true,
      externalCallSid: null,
      status: "in_progress",
      disclosureScript,
    };
  }

  if (input.provider === "exotel") {
    const sid = input.credentials?.EXOTEL_ACCOUNT_SID || process.env.EXOTEL_ACCOUNT_SID;
    const key = input.credentials?.EXOTEL_API_KEY || process.env.EXOTEL_API_KEY;
    const token = input.credentials?.EXOTEL_API_TOKEN || process.env.EXOTEL_API_TOKEN;
    const callerId = input.credentials?.EXOTEL_CALLER_ID || process.env.EXOTEL_CALLER_ID;
    const subdomain = input.credentials?.EXOTEL_SUBDOMAIN || process.env.EXOTEL_SUBDOMAIN || "api.exotel.com";

    if (!sid || !key || !token || !callerId) {
      return {
        initiated: false,
        blockedReason: "Exotel credentials are not configured. Configure in Integrations.",
        externalCallSid: null,
        status: "failed",
        disclosureScript,
      };
    }

    try {
      const auth = Buffer.from(`${key}:${token}`).toString("base64");
      const body = new URLSearchParams({
        From: input.toPhone,
        CallerId: callerId,
        CallType: "trans",
      });
      if (input.callbackUrl) body.set("StatusCallback", input.callbackUrl);

      const res = await fetch(
        `https://${subdomain}/v1/Accounts/${sid}/Calls/connect.json`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${auth}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: body.toString(),
          signal: AbortSignal.timeout(12000),
        }
      );
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Exotel API ${res.status}: ${text.slice(0, 150)}`);
      }
      const data = (await res.json()) as { Call?: { Sid?: string } };
      return {
        initiated: true,
        externalCallSid: data.Call?.Sid || null,
        status: "in_progress",
        disclosureScript,
      };
    } catch (err) {
      return {
        initiated: false,
        blockedReason: err instanceof Error ? err.message : "Exotel call dispatch failed",
        externalCallSid: null,
        status: "failed",
        disclosureScript,
      };
    }
  }

  // Twilio provider
  const twSid = input.credentials?.TWILIO_ACCOUNT_SID || process.env.TWILIO_ACCOUNT_SID;
  const twToken = input.credentials?.TWILIO_AUTH_TOKEN || process.env.TWILIO_AUTH_TOKEN;
  const twFrom = input.credentials?.TWILIO_FROM_NUMBER || process.env.TWILIO_FROM_NUMBER;

  if (!twSid || !twToken || !twFrom) {
    return {
      initiated: false,
      blockedReason: "Twilio credentials are not configured. Configure in Integrations.",
      externalCallSid: null,
      status: "failed",
      disclosureScript,
    };
  }

  try {
    const auth = Buffer.from(`${twSid}:${twToken}`).toString("base64");
    const twiml = `<Response><Say>${disclosureScript}</Say></Response>`;
    const body = new URLSearchParams({
      To: input.toPhone,
      From: twFrom,
      Twiml: twiml,
    });
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${twSid}/Calls.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: body.toString(),
        signal: AbortSignal.timeout(12000),
      }
    );
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Twilio API ${res.status}: ${text.slice(0, 150)}`);
    }
    const data = (await res.json()) as { sid?: string };
    return {
      initiated: true,
      externalCallSid: data.sid || null,
      status: "in_progress",
      disclosureScript,
    };
  } catch (err) {
    return {
      initiated: false,
      blockedReason: err instanceof Error ? err.message : "Twilio call dispatch failed",
      externalCallSid: null,
      status: "failed",
      disclosureScript,
    };
  }
}
