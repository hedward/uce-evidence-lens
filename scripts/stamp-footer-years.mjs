import { globSync, readFileSync, writeFileSync } from "node:fs";

// These integration pages promise script-free HTML. Only stamp the built copies.
const year = new Date().getUTCFullYear();
const pages = globSync("dist/{claude,gemini,gpt}/**/index.html");
if (!pages.length) throw new Error("No integration pages found in dist.");

for (const page of pages) {
  const html = readFileSync(page, "utf8");
  const footerStart = html.indexOf("<footer");
  const footer = html.slice(footerStart);
  const publisher = / · (?:© [0-9]{4} )?Copyright by UCE,/;
  if (footerStart < 0 || !publisher.test(footer)) {
    throw new Error(`Missing footer attribution in ${page}`);
  }
  const updated = footer.replace(publisher, ` · © ${year} Copyright by UCE,`);
  writeFileSync(page, html.slice(0, footerStart) + updated);
}
