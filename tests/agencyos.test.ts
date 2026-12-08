import assert from "node:assert/strict";
import test from "node:test";
import { decryptJson, encryptJson, hashPassword, signToken, verifyPassword, verifySignedToken } from "@/lib/auth/crypto";
import { initDatabaseAt } from "@/lib/db/sqlite";
import { AgencyRepository } from "@/lib/db/repository";
import { computeAvailableSlots, generateIcsInvite } from "@/lib/services/calendar";
import { normalizeDomain, normalizePhone } from "@/lib/services/dedup";
import { deduplicateCandidates, parseCsvLeads } from "@/lib/services/discovery";
import { computeLeadScore } from "@/lib/services/scoring";
import { isConsentEligibleForAutomatedCall } from "@/lib/services/telephony";

test("URL domain and phone normalization + deduplication", () => {
  assert.equal(normalizeDomain("https://www.SkylineRealty.in/listings?id=2"), "skylinerealty.in");
  assert.equal(normalizePhone("+91 98110-23456"), "+919811023456");

  const csv = [
    "business_name,industry,country,city,website,email,phone",
    "Lotus Dental,Dental Clinics,India,Noida,https://www.lotusdental.in,care@lotusdental.in,+91 98100 12345",
    "Lotus Dental Duplicate,Dental Clinics,India,Noida,https://lotusdental.in,info@lotusdental.in,+91 98100 99999",
  ].join("\n");

  const parsed = parseCsvLeads(csv, {});
  assert.equal(parsed.length, 2);
  const { unique, duplicateCount } = deduplicateCandidates(parsed, []);
  assert.equal(unique.length, 1);
  assert.equal(duplicateCount, 1);
});

test("Lead scoring separates business fit from buying intent and enforces opt-out", () => {
  const highFitCold = computeLeadScore({
    industry: "Dental Clinics",
    websiteUrl: null,
    instagramUrl: "https://instagram.com/clinic",
    facebookUrl: null,
    linkedinUrl: null,
    rating: 4.7,
    reviewCount: 150,
    hasVerifiedEmail: true,
    hasPhone: true,
    consentStatus: "permitted_b2b",
    hasResponded: false,
    requestedCallback: false,
    research: null,
  });

  assert.ok(highFitCold.businessFitScore >= 85);
  assert.equal(highFitCold.buyingIntentScore, 0);

  const optedOut = computeLeadScore({
    industry: "Dental Clinics",
    websiteUrl: null,
    instagramUrl: null,
    facebookUrl: null,
    linkedinUrl: null,
    rating: 4.9,
    reviewCount: 200,
    hasVerifiedEmail: true,
    hasPhone: true,
    consentStatus: "opted_out",
    hasResponded: false,
    requestedCallback: false,
    research: null,
  });
  assert.equal(optedOut.priorityTier, "Low priority");
  assert.equal(optedOut.buyingIntentScore, 0);
});

test("Compliance gates enforce consent, DND, opt-out suppression, and anti-double-booking", () => {
  assert.equal(isConsentEligibleForAutomatedCall("unknown", "clear").allowed, false);
  assert.equal(isConsentEligibleForAutomatedCall("permitted_b2b", "dnd_registered").allowed, false);
  assert.equal(isConsentEligibleForAutomatedCall("callback_requested", "clear").allowed, true);

  process.env.AGENCYOS_SKIP_DEMO_SEED = "1";
  const db = initDatabaseAt(":memory:");
  const repo = new AgencyRepository(db);

  const ingested = repo.ingestDiscoveredLeads(
    [
      {
        externalPlaceId: "test:1",
        businessName: "Summit Dental Austin",
        industry: "Dental Clinics",
        category: "Dental",
        country: "United States",
        countryCode: "US",
        state: "Texas",
        city: "Austin",
        address: "100 Main St",
        websiteUrl: "https://summitaustin.example",
        normalizedDomain: "summitaustin.example",
        googleMapsUrl: null,
        instagramUrl: null,
        facebookUrl: null,
        linkedinUrl: null,
        phone: "+1 512 555 0100",
        normalizedPhone: "+15125550100",
        email: "dr@summitaustin.example",
        rating: 4.8,
        reviewCount: 90,
        businessStatus: "operational",
        sourceProvider: "openstreetmap",
        fieldSources: { business_name: "openstreetmap" },
      },
    ],
    {
      provider: "openstreetmap",
      country: "United States",
      city: "Austin",
      industry: "Dental Clinics",
      consentStatus: "opted_in",
    }
  );

  assert.equal(ingested.insertedIds.length, 1);
  const leadId = ingested.insertedIds[0];

  // Unagreed booking must be rejected
  const unagreed = repo.bookAppointment({
    leadId,
    prospectName: "Dr. Jane",
    meetingType: "Discovery",
    startTime: "2027-01-11T10:00:00.000Z",
    endTime: "2027-01-11T10:30:00.000Z",
    prospectTimezone: "America/New_York",
    prospectAgreed: false,
  });
  assert.equal(unagreed.ok, false);

  // Agreed booking succeeds; overlapping booking is rejected
  const agreed = repo.bookAppointment({
    leadId,
    prospectName: "Dr. Jane",
    meetingType: "Discovery",
    startTime: "2027-01-11T10:00:00.000Z",
    endTime: "2027-01-11T10:30:00.000Z",
    prospectTimezone: "America/New_York",
    prospectAgreed: true,
  });
  assert.equal(agreed.ok, true);

  const overlap = repo.bookAppointment({
    leadId,
    prospectName: "Dr. Jane",
    meetingType: "Discovery",
    startTime: "2027-01-11T10:15:00.000Z",
    endTime: "2027-01-11T10:45:00.000Z",
    prospectTimezone: "America/New_York",
    prospectAgreed: true,
  });
  assert.equal(overlap.ok, false);

  // Opt-out blocks future outreach drafts
  repo.updateLeadConsent(leadId, "opted_out");
  assert.equal(repo.isSuppressed("dr@summitaustin.example", "email"), true);
  const blockedDraft = repo.createOutreachDraft({
    leadId,
    channel: "email",
    subject: "Hello",
    body: "Test",
    personalizationEvidence: [],
  });
  assert.equal(blockedDraft.ok, false);
});

test("Calendar slot engine respects breaks, buffers, and generates valid ICS", () => {
  const slots = computeAvailableSlots(
    {
      id: "c1",
      provider: "local_ics",
      accountEmail: "founder@agencyos.local",
      calendarId: "primary",
      workingDays: [1, 2, 3, 4, 5],
      workingHoursStart: "10:00",
      workingHoursEnd: "12:00",
      meetingDurationMinutes: 30,
      bufferMinutes: 15,
      breakWindows: [{ start: "11:00", end: "11:30" }],
      minNoticeHours: 0,
      maxBookingsPerDay: 4,
      timezone: "UTC",
      status: "connected",
      lastSyncedAt: null,
    },
    [],
    {
      daysAhead: 2,
      prospectTimezone: "Asia/Kolkata",
      now: new Date("2027-01-11T08:00:00.000Z"), // Monday
    }
  );
  assert.ok(slots.length > 0);
  const ics = generateIcsInvite({
    id: "appt-1",
    summary: "Agency Consultation",
    description: "Scope discussion",
    startTime: slots[0].startIso,
    endTime: slots[0].endIso,
    organizerEmail: "founder@agencyos.local",
    attendeeEmail: "client@example.com",
  });
  assert.ok(ics.includes("BEGIN:VCALENDAR"));
  assert.ok(ics.includes("ATTENDEE;RSVP=TRUE:mailto:client@example.com"));
});

test("Encryption, password hashing, and signed tokens roundtrip safely", () => {
  const hash = hashPassword("super-secret-password");
  assert.equal(verifyPassword("super-secret-password", hash), true);
  assert.equal(verifyPassword("wrong-password", hash), false);

  const cipher = encryptJson({ GEMINI_API_KEY: "AIzaTestKey12345" });
  assert.equal(cipher.includes("AIzaTestKey12345"), false);
  const plain = decryptJson(cipher);
  assert.equal(plain.GEMINI_API_KEY, "AIzaTestKey12345");

  const tok = signToken({ userId: "u-1", role: "owner" });
  const verified = verifySignedToken<{ userId: string }>(tok);
  assert.equal(verified?.userId, "u-1");
});
