import { demoRecord, DEMO_RECORD_ID, DEMO_VERIFICATION_URL } from "./demo";
import { base64UrlToBytes } from "../verification/crypto";
import { parseUceRecord } from "./parser";
import type { UceRecord } from "../types/record";
import {
  ValidationError,
  isArweaveId,
  isSha256,
  parseUntrustedJson,
  requiredObject,
  requiredString,
  safeHttpsUrl,
} from "../security/untrusted";

export const MAX_RESPONSE_BYTES = 1_000_000;
const ALLOWED_HOSTS = ["cbyuce.com", "arweave.net"] as const;

export type FetchLike = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export class PublicRecordError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "invalid_input"
      | "network"
      | "cors"
      | "http"
      | "invalid_response"
      | "unsupported",
  ) {
    super(message);
    this.name = "PublicRecordError";
  }
}

async function readBoundedText(
  response: Response,
  controller: AbortController,
): Promise<string> {
  const contentLength = response.headers.get("content-length");
  if (
    contentLength &&
    /^\d+$/.test(contentLength) &&
    Number(contentLength) > MAX_RESPONSE_BYTES
  ) {
    void response.body?.cancel().catch(() => undefined);
    controller.abort();
    throw new PublicRecordError(
      "Public response exceeds the 1 MB safety limit.",
      "invalid_response",
    );
  }
  if (!response.body) return "";

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      byteLength += value.byteLength;
      if (byteLength > MAX_RESPONSE_BYTES) {
        void reader
          .cancel("Response exceeded the safety limit.")
          .catch(() => undefined);
        controller.abort();
        throw new PublicRecordError(
          "Public response exceeds the 1 MB safety limit.",
          "invalid_response",
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

// Arweave isolates each transaction on a lowercase, unpadded Base32 host.
// Derive the destination from the validated transaction ID, never a response body.
function transactionUrl(txId: string): URL {
  const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
  let label = "";
  let bits = 0;
  let buffer = 0;
  for (const byte of base64UrlToBytes(txId)) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      label += alphabet[(buffer >>> bits) & 31];
    }
  }
  if (bits) label += alphabet[(buffer << (5 - bits)) & 31];
  return new URL(`https://${label}.arweave.net/${txId}`);
}

async function fetchJson(
  url: URL,
  fetcher: FetchLike,
  expectedArweaveTxId?: string,
): Promise<unknown> {
  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 10_000);
  try {
    const options: RequestInit = {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    };
    let response = await fetcher(url, options);
    // Some gateways return 302 without a usable Location header. Retry once
    // under the original deadline, with no further redirects.
    if (
      expectedArweaveTxId &&
      response.status === 302 &&
      !response.redirected &&
      (!response.url || response.url === url.href) &&
      !response.headers.has("location")
    ) {
      void response.body?.cancel().catch(() => undefined);
      response = await fetcher(transactionUrl(expectedArweaveTxId), {
        ...options,
        redirect: "error",
      });
    }
    if (!response.ok)
      throw new PublicRecordError(
        `Public source returned HTTP ${response.status}.`,
        "http",
      );
    if (response.url) {
      const finalUrl = safeHttpsUrl(response.url, ALLOWED_HOSTS);
      if (expectedArweaveTxId) {
        const finalTxId = finalUrl.pathname.split("/").filter(Boolean)[0];
        if (finalTxId !== expectedArweaveTxId) {
          throw new PublicRecordError(
            "The Arweave response URL does not match the requested transaction.",
            "invalid_response",
          );
        }
      }
    }
    const text = await readBoundedText(response, controller);
    if (!text.trim()) {
      throw new PublicRecordError(
        "Public response has no JSON body.",
        "invalid_response",
      );
    }
    try {
      return parseUntrustedJson(text);
    } catch (error) {
      throw new PublicRecordError(
        error instanceof Error
          ? error.message
          : "Public response was not valid JSON.",
        "invalid_response",
      );
    }
  } catch (error) {
    if (error instanceof PublicRecordError) throw error;
    if (timedOut) {
      throw new PublicRecordError(
        "The public source did not finish responding within 10 seconds.",
        "network",
      );
    }
    const message =
      error instanceof Error ? error.message : "Network request failed.";
    const likelyCors = /fetch|cors|network/i.test(message);
    throw new PublicRecordError(
      likelyCors
        ? "Live retrieval is unavailable from this browser origin. Use the bundled demo, an Arweave URL, or paste public JSON."
        : "The public source could not be reached.",
      likelyCors ? "cors" : "network",
    );
  } finally {
    clearTimeout(timeout);
  }
}

interface ClassifiedInput {
  url: URL;
  loadedFrom: UceRecord["loadedFrom"];
  expectedId?: string;
  sourceArweaveTxId?: string;
}

export function classifyPublicInput(
  input: string,
): ClassifiedInput | { demo: true } {
  const value = input.trim();
  if (
    !value ||
    value.toLowerCase() === "demo" ||
    value === DEMO_RECORD_ID ||
    value === DEMO_VERIFICATION_URL
  ) {
    return { demo: true };
  }
  if (isSha256(value)) {
    return {
      url: new URL(
        `https://cbyuce.com/verify/${value.toLowerCase()}?format=json`,
      ),
      expectedId: value.toLowerCase(),
      loadedFrom: "cbyuce",
    };
  }
  let url: URL;
  try {
    url = safeHttpsUrl(value, ALLOWED_HOSTS);
  } catch (error) {
    throw new PublicRecordError(
      error instanceof Error
        ? error.message
        : "Unsupported public record input.",
      "invalid_input",
    );
  }
  if (url.hostname === "cbyuce.com") {
    const match = /^\/verify\/([a-f0-9]{64})\/?$/i.exec(url.pathname);
    const expectedId = match?.[1]?.toLowerCase();
    if (!expectedId) {
      throw new PublicRecordError(
        "Only public CbyUCE /verify/<record-hash> URLs are supported.",
        "unsupported",
      );
    }
    url.search = "?format=json";
    return { url, loadedFrom: "cbyuce", expectedId };
  }
  const txId = url.pathname.split("/").filter(Boolean)[0];
  if (!txId || !isArweaveId(txId)) {
    throw new PublicRecordError(
      "Arweave URLs must identify one 43-character public transaction.",
      "unsupported",
    );
  }
  return {
    url: new URL(`https://arweave.net/${txId}`),
    loadedFrom: "arweave",
    sourceArweaveTxId: txId,
  };
}

export async function loadPublicRecord(
  input: string,
  fetcher: FetchLike = fetch,
): Promise<UceRecord> {
  const classified = classifyPublicInput(input);
  if ("demo" in classified) return structuredClone(demoRecord);
  const data = await fetchJson(
    classified.url,
    fetcher,
    classified.sourceArweaveTxId,
  );
  try {
    return parseUceRecord(data, {
      source: classified.url.toString(),
      loadedFrom: classified.loadedFrom,
      expectedId: classified.expectedId,
      sourceArweaveTxId: classified.sourceArweaveTxId,
    });
  } catch (error) {
    throw new PublicRecordError(
      error instanceof Error
        ? error.message
        : "Unsupported public record response.",
      error instanceof ValidationError ? "invalid_response" : "unsupported",
    );
  }
}

const pastedSource = {
  source: "Pasted public JSON (not independently retrieved)",
  loadedFrom: "pasted_json",
} as const;

function parseDashboardExport(root: Record<string, unknown>): UceRecord {
  const summary = requiredObject(root.summary, "summary");
  // The dashboard adds a reconstructed transaction alongside the manifest fields.
  const { arweaveTransaction, ...manifest } = requiredObject(
    root.technicalDetails,
    "technicalDetails",
  );
  if (
    Object.keys(root).length !== 2 ||
    ["manifest", "verification", "summary", "technicalDetails"].some((key) =>
      Object.hasOwn(manifest, key),
    )
  ) {
    throw new ValidationError(
      "Paste one dashboard export with only summary and technicalDetails. The technical details must contain a single manifest.",
    );
  }
  const record = parseUceRecord(manifest, pastedSource);

  // Duplicate references may reveal a mix-up. Never use them as a source,
  // independent identifier, anchor, gateway, or verification result.
  const hash = requiredString(
    summary.cryptographicHash,
    "summary.cryptographicHash",
    64,
  );
  if (hash.toLowerCase() !== record.manifestHash) {
    throw new ValidationError(
      "The dashboard summary hash does not match the manifest hash.",
    );
  }
  if (summary.verificationUrl !== undefined) {
    const url = URL.parse(
      requiredString(summary.verificationUrl, "summary.verificationUrl"),
    );
    if (
      !url ||
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname.toLowerCase() !== `/verify/${record.manifestHash}`
    ) {
      throw new ValidationError(
        "The dashboard verification URL does not identify this manifest.",
      );
    }
  }
  if (
    (summary.blockchainTransaction !== undefined &&
      summary.blockchainTransaction !== (record.arweaveTxId ?? "Pending")) ||
    (arweaveTransaction !== undefined &&
      (!record.arweaveTxId ||
        requiredObject(arweaveTransaction, "arweaveTransaction").txId !==
          record.arweaveTxId))
  ) {
    throw new ValidationError(
      "The dashboard transaction does not match the manifest anchor.",
    );
  }
  record.compatibilityNotes?.unshift(
    "Lens imported the manifest from the dashboard export. The summary and reconstructed Arweave details are unverified and excluded from the checks.",
  );
  return record;
}

export function loadPastedRecord(text: string): UceRecord {
  const root = requiredObject(parseUntrustedJson(text), "record");
  if (Object.hasOwn(root, "technicalDetails"))
    return parseDashboardExport(root);
  if (Object.hasOwn(root, "manifest") && Object.hasOwn(root, "schema")) {
    throw new ValidationError(
      "Paste one manifest or one public response at a time.",
    );
  }
  return parseUceRecord(root, pastedSource);
}
