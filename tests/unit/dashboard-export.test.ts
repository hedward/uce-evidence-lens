import { describe, expect, it, vi } from "vitest";
import standard from "../../public/demo/uce-evidence-lens-logo-tagline-v1.0.uce.json";
import { loadPastedRecord, loadPublicRecord } from "../../src/records/loader";
import { ValidationError } from "../../src/security/untrusted";
import { verifyRecord } from "../../src/verification/evidence";
import extended from "../fixtures/extended-production.json";
import samples from "../fixtures/january-routing/records.json";

const txId = "A".repeat(43);
const paste = (value: unknown) => loadPastedRecord(JSON.stringify(value));

function dashboard() {
  return {
    summary: {
      cryptographicHash: extended.hashes.manifestHash,
      blockchainTransaction: txId,
      verificationUrl: `https://untrusted.example/verify/${extended.hashes.manifestHash}`,
      workTitle: "Untrusted text",
      verification: { hashMatches: true, sigValid: true },
    },
    technicalDetails: {
      ...structuredClone(extended),
      anchors: { ...extended.anchors, arweave: { txId } },
      arweaveTransaction: {
        txId,
        gatewayUrls: ["https://untrusted.example/"],
        tagsSource: "reconstructed",
        tags: [{ name: "Title", value: "Untrusted text" }],
      },
    },
  };
}

describe("pasted CbyUCE dashboard exports", () => {
  it.each([
    { id: "Standard", manifest: standard },
    { id: "Extended", manifest: extended },
    ...samples,
  ])(
    "preserves the complete manifest and raw check results for $id",
    async ({ manifest }) => {
      const data = dashboard();
      const original = {
        ...manifest,
        anchors: { ...manifest.anchors, arweave: { txId } },
        futureField: ["retained"],
      };
      const record = paste({
        summary: {
          ...data.summary,
          cryptographicHash: original.hashes.manifestHash,
          verificationUrl: `https://untrusted.example/verify/${original.hashes.manifestHash}`,
        },
        technicalDetails: {
          ...original,
          arweaveTransaction: data.technicalDetails.arweaveTransaction,
        },
      });
      const raw = paste(original);
      expect(record.publicManifest).toEqual(original);
      expect({ ...record, compatibilityNotes: raw.compatibilityNotes }).toEqual(
        raw,
      );
      expect(record.id).toBeUndefined();
      expect(record.serverHashMatches).toBeUndefined();
      expect(record.serverSignatureValid).toBeUndefined();
      expect(record.compatibilityNotes?.[0]).toContain("unverified");
      const result = await verifyRecord(record);
      const baseline = await verifyRecord(raw);
      expect({ ...result, checkedAt: baseline.checkedAt }).toEqual(baseline);
    },
  );

  it("leaves a pending manifest without a transaction or independent identifier", () => {
    const record = paste({
      summary: {
        cryptographicHash: standard.hashes.manifestHash,
        blockchainTransaction: "Pending",
      },
      technicalDetails: standard,
    });
    expect(record.id).toBeUndefined();
    expect(record.arweaveTxId).toBeUndefined();
  });

  it("reports a changed covered field even with positive summary flags and a valid signature", async () => {
    const data = dashboard();
    data.technicalDetails.work.title = "Edited";
    const result = await verifyRecord(paste(data));
    expect(result.coverage.manifestContents).toBe("mismatch");
    expect(
      result.checks.find((c) => c.id === "platform_signature")?.status,
    ).toBe("verified");
    expect(
      result.checks.some((c) => c.id === "server_verification_claim"),
    ).toBe(false);
  });

  it("keeps strict validation of the whole original text and the inner manifest", () => {
    const data = dashboard();
    const text = JSON.stringify(data);
    expect(() =>
      loadPastedRecord(
        text.replace('"summary":', '"su\\u006dmary":{},"summary":'),
      ),
    ).toThrow(/duplicate/);
    expect(() =>
      loadPastedRecord(text.replace('"reconstructed"', "9007199254740993")),
    ).toThrow(/safe range/);
    data.technicalDetails.schemaVersion = "99.0.0";
    expect(() => paste(data)).toThrow(/Unsupported record schema/);
  });

  it("rejects competing formats, invalid shapes, and conflicting record references", () => {
    const data = dashboard();
    const { summary, technicalDetails } = data;
    for (const invalid of [
      { technicalDetails },
      { ...data, summary: [] },
      { ...data, summary: {} },
      { ...data, technicalDetails: null },
      { ...data, manifest: standard },
      { ...data, verification: summary.verification },
      { ...data, ...standard },
      { ...standard, manifest: extended },
      { summary, technicalDetails: { manifest: extended } },
      {
        summary,
        technicalDetails: {
          ...technicalDetails,
          verification: summary.verification,
        },
      },
      {
        summary,
        technicalDetails: {
          ...technicalDetails,
          arweaveTransaction: { txId: "B".repeat(43) },
        },
      },
      {
        ...data,
        summary: {
          ...summary,
          cryptographicHash: standard.hashes.manifestHash,
        },
      },
      {
        ...data,
        summary: {
          ...summary,
          verificationUrl: `https://cbyuce.com/verify/${standard.hashes.manifestHash}`,
        },
      },
      { ...data, summary: { ...summary, blockchainTransaction: "Pending" } },
    ]) {
      expect(() => paste(invalid)).toThrow(ValidationError);
    }
  });

  it("does not accept a dashboard download as a public endpoint response", async () => {
    const fetcher = vi.fn(async () => Response.json(dashboard()));
    await expect(
      loadPublicRecord(extended.hashes.manifestHash, fetcher),
    ).rejects.toMatchObject({ code: "invalid_response" });
  });
});
