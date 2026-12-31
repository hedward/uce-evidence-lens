# CbyUCE manifest compatibility

Reviewed: 2026-11-04 (presentation-only alignment recheck)
Current approved publisher source reviewed: CbyUCE `main` commit
`01b861930e810d92f02994ffd2c2a81853116f0c`.
The runtime verification contract remains pinned to the previously qualified
CbyUCE commit
`81abec2654ebd2f858ae4c6302a058ce7c1bb3de`

This document defines both read/display and separately reviewed verification
capabilities in the release candidate. It is not production-release approval. The current implemented
CbyUCE publisher format is authoritative; local examples, inferred schemas, and
this compatibility table do not override it.

## Compatibility registry

| Manifest version | Profile                                                  | Read/display | Runtime signature verification                           | Runtime manifest-hash recomputation                                       |
| ---------------- | -------------------------------------------------------- | ------------ | -------------------------------------------------------- | ------------------------------------------------------------------------- |
| `1.0.0`          | Standard, flat ES256                                     | Supported    | Reviewed flat ES256 only; reject critical/unknown JWS    | Positive-only public projection; historical non-matches remain unresolved |
| `1.1.0`          | `extended-v1`, flat ES256 with critical protected header | Supported    | Exact critical header and reviewed ES256 public key      | Reviewed Extended public projection                                       |
| `2.0.0`          | Standard hybrid ES256 + ML-DSA-65                        | Supported    | No pass: local engine awaits public-record qualification | No pass: laboratory projection is not release-qualified                   |
| `2.1.0`          | `extended-v1` hybrid ES256 + ML-DSA-65                   | Supported    | No pass: local engine awaits public-record qualification | No pass: laboratory projection is not release-qualified                   |

An unknown future version is rejected as unsupported. Recognizing a version
means only that its public JSON can be parsed into a bounded display model. It
does not imply complete JSON Schema validation, cryptographic coverage, key
trust, authorship, ownership, or truth of recorded assertions.

The registry lives in `src/records/manifest-compatibility.ts`. Callers must use
its exact-version capabilities rather than inferring behavior from a `1.*` or
`2.*` prefix. In particular, a `1.0.0` version label is not permission to ignore
an unknown or critical JWS protected header. A stripped or contradictory schema
marker must never downgrade an extended critical signature into the standard
verification path.

## Read and display invariants

- The parser retains a detached, bounded copy of the complete public manifest
  in `UceRecord.publicManifest`. Unknown JSON fields are retained for future
  compatibility and hash-profile review; resource-exhaustion shapes and
  non-JSON values are rejected.
- These retention bounds do not widen the loader's existing untrusted-JSON
  limits. Network and pasted JSON pass through the loader's stricter total-size,
  string, depth, array, and object limits first; the manifest retainer is an
  additional defense and not a promise to accept larger documents.
- `recordDetails` and connector `source` are retained separately for display.
  Their contents, licenses, provenance statements, and other creator or
  publisher claims remain **recorded assertions**, not authenticated facts.
- Exact supported labels remain `sha256` and `RFC8785`. Other algorithm or
  canonicalization labels are rejected rather than treated as trusted.
- Historical `1.0.0` records may omit schema-optional display fields. Missing
  filenames and work labels use explicit “not recorded” placeholders. A missing
  `manifestVersion` remains absent; Evidence Lens does not invent a recorded
  version.
- Present fields with invalid types are rejected. Compatibility handling does
  not silently convert malformed strings, objects, arrays, numbers, hashes, or
  transaction identifiers.
- Extended public license text is allowed within the reviewed public-record
  bounds. It is still rendered as inert text and is not interpreted as a legal
  conclusion.

The reviewed publisher implementation is represented by these public contract
areas: the evidence-manifest collection/schema helpers, the manifest builder,
the extended-record profile, the signing services, and the public verification
route. Evidence Lens summarizes their observable contract; it does not copy
publisher implementation code or private configuration.

## Profile boundaries

Standard `1.0.0` and `2.0.0` records do not hash every field present in the final
manifest. The reviewed Standard public projection covers schema/version, an
optional complete connector source, one file's byte count and SHA-256 digest,
Merkle root, identity assurance with its recorded timestamp, and attestations.
It excludes work/title, policy/license, AI disclosures, file names and other
descriptors, generated fields, hybrid metadata, audit events, signatures,
anchors, and the manifest's own hash. A `1.0.0` **match** may be reported as a
match for this narrow projection. Historical non-matches are **unsupported**
as a tampering conclusion: earlier records can lack their original preimage
timestamps under the same schema version. Lens does not guess alternative
timestamps or perform historical recovery.

Extended `1.1.0` now has a reviewed local runtime verifier, described in the
[production-fixture checkpoint](hash-profiles/EXTENDED-1.1-VERIFICATION.md).
It hashes the retained public manifest projection, not display values or server
flags. Original JSON is checked for duplicate decoded keys, invalid Unicode,
unsafe/lossy numbers and resource limits before parsing. A digest match and a
trusted signature are distinct checks. License agreement and normalized Extended
detail shape are validated without rewriting the input. Unknown critical headers
or wire hash profiles remain unsupported. Version `2.1.0` shares broader hash
coverage in the laboratory but is not enabled as a runtime pass.

The hybrid engine implements ES256 compact JWS and ML-DSA-65 verification over
the same 32-byte recorded digest, including the exact `2.1.0` critical header.
It uses only reviewed application-owned public keys. The public ML-DSA-65 key
is pinned from the same immutable JWKS as the existing P-256 key, with SHA-256
fingerprint `57e679254e52c8a546fccae09c4c269943e1b01a6003ca7c98ce5261aabe009b`.
The signature's key references and library labels are unsigned hints, never
trust roots, fetch URLs, or code-selection inputs. See the
[hybrid qualification record](hash-profiles/HYBRID-QUALIFICATION.md) for the
remaining public-record and paired-verification gates.

## Fixtures and release gates

The [hash-contract draft and vector package](hash-profiles/CURRENT-AND-FORWARD-CONTRACT.md)
pins the current publisher projections and compares independent synthetic
outputs with selected publisher functions. The September 21 real 1.1.0 fixture
and runtime tests additionally support the local capability listed above.
Product priority is current/future records, not historical recovery.
Older standard versions span different timestamp construction under unchanged
schema labels; leave ambiguous checks unsupported. Prefer reviewed extended
coverage and a hash-bound explicit profile for future issuance. See the
[verification scope](hash-profiles/VECTOR-VERIFICATION.md).

Read/display fixtures for `1.1.0`, `2.0.0`, and `2.1.0` are synthetic compatibility
documents. Their signatures, key references, library labels, and claims are not
real CbyUCE records. A separate synthetic hybrid cryptographic interoperability
fixture signs in memory with the publisher's installed `@noble/post-quantum@0.4.1`
algorithm and verifies with the client's `0.7.1` implementation and Node 24;
it is not a publisher-issued public record or release qualification. The existing bundled demo
continues to cover the original `1.0.0` experience. Separately,
`tests/fixtures/extended-production.json` is the actual public 1.1.0 record, not
synthetic; its source and immutable digest are documented in the checkpoint.

Cryptographic support for any additional profile is release-blocked until all
of the following exist and receive paired publisher/Lens review:

1. public fixtures issued by the publisher;
2. a versioned, reproducible hash profile with public canonical preimage and
   digest vectors;
3. reviewed public-key material and rotation/history rules;
4. downgrade and critical-header rejection tests; and
5. independent positive and tamper-negative verification tests.

Before every Evidence Lens release, compare the current publisher contract with
the pinned commit above. Any publisher drift requires updating this document,
the registry, synthetic read fixtures, and the paired review record before
release. Feature flags or implemented code paths must not be described as
deployed without separate deployment evidence.

## September 22 alignment recheck

The publisher checkout still resolves to the pinned revision above. A fresh
read-only `contract:hash:publisher` run passed all 23 comparisons. The reviewed
manifest/schema, preimage, serializer and signing implementation files have no
local drift. The only tracked publisher diff is the previously reviewed
candidate-origin CORS addition in the verification route and its test. Neither
publisher checkout nor candidate application source was modified by this review.

Fresh public Standard 1.0.0 (`cc94e8…`) and Extended 1.1.0 (`d16afb…`) API
manifests match the reviewed fixtures after allowing only the excluded
post-upload manifest self-anchor. The immutable Extended JSON is still 4,137
bytes with transport SHA-256
`523f518e36a544e4c4503d1a021b021608887cc18832017ab4ec9f15ec0e1b67`.
Both use the reviewed classical key; Extended retains its exact `extended-v1`
critical JWS header. Fresh browser verification of the live Extended Arweave
record passed hash recomputation, ES256 and independently retrieved chronology.

This confirms the reviewed source contract and these public records, not an
independently identified production deployment commit, new issuance, every
historical record or unknown future versions. PQ issuance is still outside
the current release scope and 2.x passes remain gated. After preview DNS was
restored, actual-origin CbyUCE retrieval and browser/WebMCP verification passed
for Extended `d16afb…` and Standard/Figma `cc7680…`. The preview still serves
Vite development modules without the configured production headers, so exact
production-artifact qualification remains open; see the
[restored-preview QA results](RELEASE-QA.md#restored-preview-actual-origin-smoke-check).

## September 29 alignment recheck

The publisher HEAD remains exactly `81abec2654ebd2f858ae4c6302a058ce7c1bb3de`.
All 23 independent publisher-contract comparisons pass again. Hash, serializer,
schema and signing sources have no local drift; the existing exact-origin CORS
route/test diff does not change their contract. Fresh public Standard/Figma
`cc7680…` and Extended `d16afb…` responses retain the reviewed schema and ES256
headers. Extended differs from the captured fixture only in the excluded
post-upload self-anchor. No publisher changes or new records were made.

Only 1.0.0 and 1.1.0 classical verification is release-qualified. The hybrid
qualification list remains empty, so 2.0.0 and 2.1.0 cryptographic checks remain
unsupported. Publisher response flags remain reported assertions.

## October 1 chronology correction (1.1.1)

Publisher HEAD remains `81abec2654ebd2f858ae4c6302a058ce7c1bb3de` and all 23
independent publisher-contract comparisons pass. The selected hash/preimage,
serializer and signing sources remain unchanged. The existing publisher CORS
route/test changes are outside that contract and were not modified.

The public Extended file `qPwf5AxunXpjpc9ZMAXUFXVOCdhR5COnfQDZxlP7mec` is indexed
inside ANS-104 bundle `3AMd3Dlx_0yWt77XY_MPupiERPQAGaGYM86Vzg_PtGk`. A direct
`/tx/<item>/status` request returns 404 even though the parent transaction has
confirmed block metadata. The previous generic retryable result omitted bundle
discovery. The new shared chronology path queries only a fixed Turbo Gateway
metadata endpoint, follows at most four validated parent links, and checks the
root transaction's status against its block hash, height and membership. Any
indexed block/date must agree. Requests have byte, time and depth limits;
redirects, cycles, malformed identifiers and arbitrary destinations cannot pass.

Bundle relationships remain **gateway-reported**, not cryptographically verified
item inclusion. The returned block date is an anchoring timestamp, not a proven
creation date or exact upload time. No original file or entire bundle is fetched.
The live captured fixture records block 2,005,758 at 2026-09-21T21:08:55Z and is
retained in `tests/fixtures/arweave-extended-bundle.json`. File chronology uses
the explicit file anchor, separately from the manifest anchor and publisher date.
UI, WebMCP and reports preserve this scope and incomplete verification coverage.

This update does not change any hash profile, signature rule, key, parser or
hybrid qualification. Versions 2.0.0 and 2.1.0 remain readable with their
cryptographic verification gates intact. The submitted historical v1.0.0
artifact and evidence record remain unchanged.

### October 1 gateway follow-up (1.1.2)

Publisher revision and contract remain unchanged. The 1.1.1 Cloud Run check
encountered HTTP 429 at arweave.net while browser checks succeeded. The 1.1.2
shared verifier permits one fixed Turbo Gateway status/block fallback only for
HTTP 429 or 5xx, with the existing bounds and identical metadata validation.
This changes availability, not hash/signature coverage or bundle proof strength.
Actual metadata sources are retained; invalid evidence is never bypassed.

## October 4 alignment recheck (1.1.3)

The approved publisher checkout remains at
`81abec2654ebd2f858ae4c6302a058ce7c1bb3de`. A fresh read-only
`contract:hash:publisher` run passed all 23 comparisons. The reviewed
manifest/schema, preimage, serializer, record-boundary and signing sources have
no local drift. The existing verification-route CORS change and its test remain
outside that contract; no publisher files or records were changed.

Fresh public Standard `1.0.0` (`cc94e8…` and `cc7680…`) responses retain the
reviewed flat ES256 protected header. The `cc94e8…` manifest matches its approved
fixture after allowing only the excluded post-upload manifest self-anchor.
Extended `1.1.0` (`d16afb…`) still uses `extended-v1` and the exact critical
`uceRecordFormat` ES256 header, and likewise matches its production fixture
after allowing only that self-anchor. The immutable Extended Arweave URL
returned a CDN HTML error page during this recheck, so its previously recorded
4,137-byte transport hash could not be independently refreshed today.

This recheck establishes alignment with the pinned source contract and the
observable public API records. Source revision and availability are not proof
of the revision deployed in production. No new hybrid public record was
identified; `2.0.0` and `2.1.0` cryptographic passes remain gated.

## November 4 presentation alignment review

This review supports the approved Lens design, copy and presentation update.
It does not change a verification profile, source allowlist, parser, public key,
tool schema, report schema, privacy default or publisher implementation. The
review date is November 4, 2026 in the user's America/New_York timezone.

### Current approved source and differences

The current CbyUCE `main` checkout is
`01b861930e810d92f02994ffd2c2a81853116f0c`, the merge of PR #107. This is distinct
from the Lens runtime's qualified publisher pin `81abec26` above. A read-only
comparison of those revisions and the current working files found:

- No committed or local changes to the reviewed manifest schema
  (`imports/api/evidenceManifests.js`), brand contract (`imports/api/brandLaunch.js`),
  canonical serializer (`lib/utils/cryptoUtils.js`), Extended projection and
  limits (`imports/lib/policy/extendedRecord.js` and `recordDetailsLimits.js`),
  classical/hybrid signing services, public verification route, or manifest tags.
- In the selected hash-contract source, `buildConnectorSource` in
  `server/methods/manifestMethods.js` additionally recognizes `logic-pro`
  alongside the existing music-connector platforms. This is publisher source
  drift, not a new Lens verification profile. The existing complete public
  connector source must remain retained. This review does not qualify a new
  Logic Pro public record or claim deployment of that issuance path.
- PR #107 also contains the separately authorized Arweave submission-rejection
  correction in the publisher's provider and adapter. Its presence in source
  does not prove a production deployment, successful new issuance, or a change
  to Lens's cryptographic coverage. The current publisher has other application
  changes outside this bounded manifest/signing contract review; this is not a
  full publisher audit.

The production publisher revision and feature-flag state were not independently
identified. Current source availability, the approved PR and successful old
records are not evidence that all source changes have been deployed.

### Representative public records and checks

Fresh read-only public API requests returned HTTP 200 JSON for:

- Standard `1.0.0` record
  [`cc94e8d529cfc24f6fe458470b69dca2c3ef53a78b740bb1fea9cc40d09cfd1c`](https://cbyuce.com/verify/cc94e8d529cfc24f6fe458470b69dca2c3ef53a78b740bb1fea9cc40d09cfd1c?format=json).
- Extended `1.1.0` record
  [`d16afbafda0ef0bf1be29d4f89e8629fc2aa0eae55da30103aeb5e6a59abd9a5`](https://cbyuce.com/verify/d16afbafda0ef0bf1be29d4f89e8629fc2aa0eae55da30103aeb5e6a59abd9a5?format=json).

Both manifest objects equal their approved local fixtures after excluding only
the manifest's post-upload `anchors.arweave.txId`. This comparison therefore
also preserves their recorded rights, AI declarations and signature values.
Both responses allowed the exact `https://uceevidencelens.com` origin. These
were terminal HTTP requests carrying an Origin header, not an actual-origin
browser CORS test or a fresh independent chronology check.

The immutable Extended
[Arweave manifest](https://arweave.net/jD5LXPMg9hJM-oUTTggKiHavSs1ndPhDufLu5cL6Vc8)
did not yield a usable body in this attempt; retrieval ended with HTTP 302.
Its previously recorded transport digest was not refreshed. Initial sandboxed
requests also failed DNS resolution; successful API comparisons above used
approved network access. Neither retrieval limitation is evidence that the
recorded claims are false.

The unchanged `contract:hash:publisher` script passed all **23 comparisons**
against the available pinned `81abec26` checkout, whose selected contract files
matched their committed versions. That test covers pure preimage builders and
serializers, the existing synthetic corpus and captured public Extended record.
It does not test issuance, signatures, the live network or the newer source
revision. Its revision assertion was not bypassed or changed to accept current
main. The existing hash-profile, manifest-compatibility, Extended-verification,
Standard-hash and coverage suites also passed **220 tests across five files**.

### Presentation gate and retained limits

The source and fixture review supports presenting already-retained public
fields more clearly while keeping the current verification semantics. Show
the two AI questions separately: recorded training policy and the creator's
declared use of AI. Preserve the exact recorded notice, its source and its
coverage limitation. A missing declaration or a false opt-out flag is not an
affirmative grant of permission. A recorded restriction is not an enforcement
or legal-outcome determination. Do not substitute generic marketing notice
text for a record's actual values.

The current approved publisher and both real fixtures also support displaying
`manifest.attestations.claimantAdoption.text`, with its separate recorded
`accepted` value and timestamp. Text presence alone does not establish adoption
or identity. Creator process descriptions occur at
`manifest.aiProvenance.aiCreativeProcess` and, for Extended records,
`manifest.recordDetails.copyright.aiCreativeProcess`. Keep the source explicit
and preserve both values when present; do not silently merge conflicting
declarations or invent a human contribution. Existing historical oath fields
remain distinct from the claimant-adoption statement.

Standard `1.0.0` policy, work and AI fields remain outside its narrow checked
hash projection, while complete attestations are included only when that
projection successfully matches. Extended `1.1.0` may cover these fields under its reviewed
projection, but a covered declaration is still a declaration. A signature over
the recorded hash does not repair missing or mismatched content coverage.
Keep unsupported profiles, unresolved Standard reconstruction, source-reported
chronology and unreadable or absent values explicit. Runtime `2.0.0` and
`2.1.0` cryptographic passes remain gated.

The scoped pre-edit publisher review is complete for this presentation-only
change. It is not release approval, a new publisher/Lens qualification or a
claim of automatic compatibility with new issuance. Recheck publisher drift
and the actual-origin application before release approval; any new-format or
expanded cryptographic claim requires its own public vectors and paired review.
Production deployment remains under the user's manual control.

## December 30, 2026 review for January 11 to 15

Reviewed publisher main `8b285189f5a8083a6fdcc512e619afd1d8f3cb28` and
integration `b8f9ff4d7dddcd724af52c665a29ab790f8fdf2f` against Lens
`633ffab7fb6aa7abea158ba1466bdb18469b9064`. The reviewed manifest builders,
serializers and record limits match between these two publisher revisions.
Neither revision identifies the deployed server. Preserve the separate legacy
`81abec26` contract fixtures and the empty hybrid qualification list.

Since that contract, the publisher can include an explicit
`uceClaimParticulars` header with a Standard claimant snapshot, link an earlier
fingerprint in Extended details, and include Logic Pro connector source.
The two approved public examples, Standard `cc94e8d5` and Extended `d16afbaf`,
both matched the reviewed ES256 signature and digest checks. Both immutable
manifests matched the public API after accounting for the manifest's own
transaction ID. Neither exercises the new Standard snapshot. The 4,137-byte
Extended transport SHA-256 matched the September capture.

Both file status requests returned HTTP 400 on arweave.net. The Turbo index
identified distinct parents, found in blocks 1991553 and 2005758 respectively.
The file relationship remains gateway-reported. A direct manifest date cannot
substitute for the file date.

### Public field comparison

The exported [synthetic corpus](../tests/fixtures/hash-profiles/current-public.json)
contains four deliberately unsigned public records and expected results.
The [comparison tests](../tests/contracts/current-publisher.test.ts) parse the
complete public object and independently compare the projected fields, canonical
JSON, each UTF-8 byte and SHA-256. No publisher code, keys, private material or
live submission is required. Run `npm run check` to repeat the comparison.
Keep the original contract tests and their older source pin intact.

| Version        | Canonical bytes | SHA-256 prefix | Difference found and disposition                                                                                               |
| -------------- | --------------: | -------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Standard 1.0.0 |           2,268 | `eb10aa0c7871` | Bytes match. Check the display against the snapshot and require the matching marker.                                           |
| Standard 2.0.0 |           2,268 | `486fb6c5989c` | Same snapshot checks in the laboratory. Hybrid release remains on hold.                                                        |
| Extended 1.1.0 |           2,989 | `ad461708ac1b` | Bytes match. The existing critical header and license rules apply.                                                             |
| Extended 2.1.0 |           3,329 | `7ad233b5db50` | Bytes match. The prior detail validator rejected a revised fingerprint declaration. The laboratory now checks its exact shape. |

Standard covers the schema and version, optional source, one file's byte
count and digest, Merkle root, algorithm and canonicalization labels, identity
assurance and complete attestations. Anchors, audit and signature slots use
fixed placeholders. The reviewed snapshot adds copyright details, work,
AI disclosure and license to the claimant attestation. Changing a display
copy alone leaves the projected bytes unchanged. Lens compares the complete
work, AI disclosure and license copies separately and withholds a pass on
disagreement, an unsupported shape, or a missing or unrecognized marker.
The top-level AI training flags, filename, file transaction and remaining
policy fields stay outside this projection. Older records without the snapshot
keep their historical rules. A missing historical timestamp is never guessed.

Extended directly covers work, complete policy and AI disclosures, files,
file storage, identity, attestations, schema and manifest versions, registration
and generator fields, metadata and source when present, hash parameters,
Merkle root and complete public record details. A fingerprint declaration
covers a creator's statement about an earlier version. No private match or
separate record verification follows from that statement. Both formats exclude
the actual signatures, audit trail, manifest transaction and its own digest.

The current examples test digest agreement only. New declaration profiles
await genuine public examples before a runtime content pass. Neither hybrid
version has a runtime signature or digest pass. An unsigned example can
exercise a known digest projection without validating a signature.

### January 18 to 29 routing review, run December 30, 2026

The local publisher candidate extends `b8f9ff4d7dddcd724af52c665a29ab790f8fdf2f`
with a signed Standard training policy. The browser candidate extends
`633ffab7fb6aa7abea158ba1466bdb18469b9064`. These are local changes.
Preserve the two reviewed public examples and earlier synthetic fixtures above.
The old Standard example has no training snapshot. The existing Extended
projection still includes the entire policy and requires the critical marker.
Only synthetic inputs exercise the new Standard training profile.

The Standard marker `uceTrainingPolicy` must equal `training-policy-v1`.
The snapshot at `attestations.aiTrainingRestrictions` has exactly three
fields. Its version is 1. Its boolean `aiOptOut` and `doNotTrain` values must
agree with each other and with the two displayed policy fields. Either
marker or snapshot requires both. Validate them separately from the
claimant's work, AI assistance and license. A false restriction flag cannot
establish permission. A historical record with neither element retains its
earlier coverage. The new Standard content check still awaits a genuine
public example before it can report a runtime pass.

The [routing tests](../tests/contracts/january-routing.test.ts) use eight
[signed samples](../tests/fixtures/january-routing/records.json) and separately
pinned [public test keys](../tests/fixtures/january-routing/public-test-keys.json).
Run `npm run check` to compare the canonical bytes and full SHA-256 digests and
verify the required signatures over each digest. These prefixes identify the
samples only.

| Format         | Opt-out on     | Opt-out off    | Required signatures |
| -------------- | -------------- | -------------- | ------------------- |
| Standard 1.0.0 | `c69fe4f2dfd8` | `8e95f4c7b778` | ES256               |
| Extended 1.1.0 | `ad461708ac1b` | `c36b62240030` | ES256               |
| Standard 2.0.0 | `95ddd22ba1c2` | `c6aa6b79eac9` | ES256 and ML-DSA-65 |
| Extended 2.1.0 | `7ad233b5db50` | `8afff894a996` | ES256 and ML-DSA-65 |

Extended requires the critical `uceRecordFormat` marker with value
`extended-v1`. Mixed profiles, missing components and changed covered fields
cannot pass. The local tests verified eight ES256 and four ML-DSA-65
signatures. The test pins are outside the application registry. Neither
hybrid version qualifies for a public pass. Preserve “Not independently
checked” across the browser, WebMCP and report until the public examples
and approved keys satisfy the qualification checklist. Recheck both public
1.x records and the conflicting timestamp control after deployment.

### February 1 to 5 key rotation review, run December 30, 2026

This offline review uses the January publisher candidate based on
`b8f9ff4d7dddcd724af52c665a29ab790f8fdf2f` and the Lens candidate based on
`633ffab7fb6aa7abea158ba1466bdb18469b9064`. The captured public Standard
`cc94e8d5` and Extended `d16afbaf` manifests retain their flat ES256 headers.
The four January hybrid samples retain the Standard training and claimant
markers or the Extended critical marker. No projection or wire change is
required. The local verifier now checks the EC thumbprint and rejects duplicate
IDs or fingerprints even when only one key validates a signature.

Run `npm run check` with Node 24. The January tests compare canonical bytes
and SHA-256 with the signed samples. The rotation tests use their separately
pinned public test keys and a disposable replacement pair for both versions.
Retained keys stay approved for verification until revoked or removed.
An unavailable, empty or ambiguous registry leaves its check unresolved.
An absent protected EC identifier in the registry also leaves that check
unresolved. ML-DSA-65 has no signed key identifier. If no key in a supplied
valid registry verifies the signature, the mismatch applies only to that set.
It cannot distinguish a removed key from an altered signature. Publisher
flags remain reported assertions. This exercise leaves the hybrid
qualification list empty and makes no live issuance or deployment claim.

### Alpha candidate review, December 30, 2026

The CbyUCE candidate at `ff876e7b089d33041ed50f7e88e39262ee56d46a`
descends from the UCE Persona integration at `b8f9ff4`. The Alpha
preparation changes keep the training choice consistent through retries and
downloads. They do not introduce another signed format. The Lens preview
uses the routing changes at `662a46b` on top of `633ffab`.

A public Alpha Extended 1.1.0 response with a revised fingerprint declaration
was tested by pasting the JSON. The two applications produced identical
canonical bytes and the recorded digest. The separate ES256 test used the
existing trusted key. Changing the declaration broke the digest match and
changing the signature failed the signature check. Neither a private file
nor its fingerprint kit was used.

The UI, WebMCP and downloaded report still withhold both independent passes
for this additional declaration. The projected digest is available in the
report. Pasted JSON supplies no independent record identifier. Do not treat
the publisher's two positive flags as independent results. Retain the
qualification gate pending an approved public regression fixture and
production review. No change to trusted origins, keys or hybrid eligibility
is part of this preview.

## CbyUCE dashboard exports, December 30, 2026

Reviewed the Alpha publisher at `ff876e7b089d33041ed50f7e88e39262ee56d46a`
and compared its download format with Standard and Extended dashboard
downloads and the corresponding public verification responses. The
dashboard wraps the manifest in `technicalDetails` alongside a `summary`.
Its optional `arweaveTransaction` field contains reconstructed tags and
links. Removing that field from each download recovered the complete
public manifest. Both training choices were also exercised in isolation.

Version 1.1.5 recognizes this envelope only in the paste flow. The summary
hash must match the manifest. Any supplied verification path and transaction
identifiers must agree. Conflicting envelopes are rejected. No summary URL
is fetched. The summary supplies no independent record identifier, training
choice, gateway, chronology or verification result. Verification continues
to use the original manifest fields. A matching projection for a declaration
awaiting public qualification still receives no independent pass. Trusted
origins, trusted keys and verification profiles are unchanged.
