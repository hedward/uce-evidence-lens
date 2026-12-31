# Arweave bundle chronology

## December 30, 2026 local browser update

The initial status lookup for a valid, explicit Arweave file-storage ID can
return HTTP 400 even when the index identifies the file as a bundled item.
For this one response from the primary gateway, Lens now tries the existing
fixed index query. It requires the exact requested ID, a valid parent AND
block metadata from the index, a confirmed root with positive confirmations,
matching block identity, height and time, and root membership. A successful
lookup reports the parent block time with the source and path. It cannot
establish inclusion of the item in that bundle or the original upload time.

HTTP 400 on a manifest, parent, fallback host, index or block still stops
that lookup. The existing bounds, redirect handling and HTTP 404 behavior
remain in force. Pending, incomplete and conflicting results cannot produce
a date. The regression data in `tests/fixtures/file-status-400.json` retains
the two observed status codes, index results and the relevant block rows.
The separate ChatGPT service pins its own verifier package. Its update
requires a reviewed source import and another parity run.

## Release 1.1.2 history

The file-date checker now recognizes Arweave bundled data items. The old checker
queried their identifiers as top-level transactions and reported 404 as a generic
retryable failure. The website and ChatGPT service used the same
versioned verifier source for this release.

On a status 404, a fixed GET query to `https://turbo-gateway.com/graphql` discovers
the immediate parent. Validated parent IDs are followed up to four levels, with
cycle detection and a 25-second total chronology deadline. Status responses are
bounded to 16 KiB, index responses to 64 KiB, and blocks to 2 MiB. Root transaction
status, block identity/height and transaction membership must agree, as must any
indexed block metadata. Original file content and full bundles are not fetched.

The first Cloud Run check of 1.1.1 exposed a separate HTTP 429 response from
arweave.net even though browser requests succeeded. Release 1.1.2 adds one fixed
Turbo Gateway fallback for status/block HTTP 429 or 5xx responses, using the same
validation and total deadline. Pending, missing, malformed, redirected or
conflicting evidence is not bypassed. Results cite the actual metadata source.
The fallback uses no new infrastructure or original-file downloads.

Direct top-level transaction checks retain their existing gateway-metadata
verification scope. Bundled item dates have `reported` status and preserve the
item, parent path, root transaction, block and source. They never become a
cryptographic item-inclusion pass. Their date is the block's recorded timestamp,
not an exact upload instant, creation date or proof of recorded claims. Genuine
rate limits, pending transactions and network failures remain retryable;
malformed, cyclic and excessive-depth relationships remain unsupported.

The real Extended sample's file maps to parent
`3AMd3Dlx_0yWt77XY_MPupiERPQAGaGYM86Vzg_PtGk`, block 2,005,758,
2026-09-21T21:08:55Z. Public metadata captured on October 1 is retained in the
fixture. The browser preview also resolved the Standard bundled demo's file to
block 1,991,553 at 2026-08-31T21:26:24Z, separately from its manifest's earlier
block. These are observed records, not automatic qualification of future formats.

Validation includes direct and bundled records, nested/cyclic/deep parents,
invalid index identifiers, index/block disagreement, missing root membership,
404/429/pending responses, response size/redirect rejection, independent file
binding, report preservation and UI/WebMCP parity. The publisher contract check
passed all 23 comparisons. Deployment observations are recorded separately;
source checks alone do not establish production behavior.

Protocol references: [ANS-104](https://github.com/ArweaveTeam/arweave-standards/blob/master/ans/ANS-104.md)
and [ar.io index API](https://docs.ar.io/apis/ar-io-node/index-querying).
