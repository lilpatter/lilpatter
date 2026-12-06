// Builds one SVG tile per project from the website's projects.json, and lists them in README.md.
// Usage: node scripts/generate-projects.mjs   (SITE_URL overrides https://lilpatter.github.io)
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";

const site = (process.env.SITE_URL || "https://lilpatter.github.io").replace(/\/$/, "");
const { projects } = await (await fetch(`${site}/projects.json`)).json();
// Each app's current version (from its latest GitHub release), which the site writes on every build.
const versions = await fetch(`${site}/versions.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function wrap(text, max, maxLines) {
  const lines = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if ((line + " " + word).trim().length > max && line) {
      lines.push(line);
      line = word;
    } else line = (line + " " + word).trim();
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, "") + "…";
  }
  return lines;
}

async function dataUrl(path) {
  const res = await fetch(`${site}/${path}`);
  return `data:${res.headers.get("content-type") || "image/png"};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
}

// Tiles share the profile card's look (scripts/generate-card.mjs): a plain dark panel with a faint
// top sheen and a hairline border, bold white titles and grey supporting text. No accent colours,
// glows or badges.
const FONT = `Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif`;
const STATUS_TEXT = { "in-development": "In development", beta: "Beta" };

function panel(W, H, r) {
  return `<defs>
    <linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.05"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <style>
      text { font-family: ${FONT}; fill: #e6edf3; }
      .strong { fill: #f0f6fc; font-weight: 600; }
      .soft { fill: #9da7b3; }
      .muted { fill: #7d8590; }
    </style>
  </defs>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="${r}" fill="#161b22"/>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="${r}" fill="url(#sheen)" stroke="#30363d"/>`;
}

function icon(href, x, y, size) {
  const r = (size * 0.225).toFixed(1);
  return `<clipPath id="icon"><rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${r}"/></clipPath>
  <image href="${href}" x="${x}" y="${y}" width="${size}" height="${size}" clip-path="url(#icon)" preserveAspectRatio="xMidYMid slice"/>
  <rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${r}" fill="none" stroke="#f0f6fc" stroke-opacity="0.08"/>`;
}

function tile(p, iconUrl) {
  const W = 340, H = 132;
  const tagline = wrap(p.tagline, 30, 2);
  const status = STATUS_TEXT[p.status];
  const top = tagline.length > 1 ? 47 : 55;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(p.name)}: ${esc(p.tagline)}">
  <title>${esc(p.name)}</title>
  ${panel(W, H, 14)}
  ${icon(iconUrl, 22, 34, 64)}
  ${status ? `<text x="${W - 20}" y="29" text-anchor="end" font-size="12" class="muted">${esc(status)}</text>` : ""}
  <text x="104" y="${top}" font-size="19" font-weight="700" letter-spacing="-0.4" class="strong">${esc(p.name)}</text>
  ${tagline.map((l, i) => `<text x="104" y="${top + 22 + i * 18}" font-size="13.5" class="soft">${esc(l)}</text>`).join("\n  ")}
  <text x="104" y="${top + 22 + tagline.length * 18 + 8}" font-size="12" class="muted">${esc(p.platforms.join(" · "))}</text>
</svg>
`;
}

// The app being announced ("spotlight" in projects.json): a wide panel on a row of its own, first,
// laid out like the profile card: a short label line, a big bold headline, and quiet facts on the right.
function spotlightTile(p, iconUrl) {
  const W = 1020, H = 232, pad = 44, size = 144;
  const version = versions[p.id];
  // "App Lock: Touch ID for any app on your Mac" reads as "Touch ID for any app on your Mac."
  let title = p.spotlight.title.replace(new RegExp(`^${p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[:–—-]\\s*`), "");
  if (!/[.!?]$/.test(title)) title += ".";
  const headline = wrap(title, 22, 2);
  const tx = pad + size + 36;
  const label = p.spotlight.label || "New";
  const facts = [...p.platforms, "Free"];
  const rx = W - pad;
  const headTop = headline.length > 1 ? 120 : 142;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(p.name)}${version ? ` ${esc(version)}` : ""}: ${esc(title)}">
  <title>${esc(p.name)}</title>
  ${panel(W, H, 18)}
  ${icon(iconUrl, pad, (H - size) / 2, size)}
  <text x="${tx}" y="76" font-size="18">
    <tspan class="strong">${esc(label)}</tspan><tspan class="muted" dx="12">•</tspan><tspan class="soft" dx="12">${esc(p.name)}${version ? ` ${esc(version)}` : ""}</tspan>
  </text>
  ${headline.map((l, i) => `<text x="${tx}" y="${headTop + i * 46}" font-size="40" font-weight="700" letter-spacing="-1" class="strong">${esc(l)}</text>`).join("\n  ")}
  ${facts.map((f, i) => `<text x="${rx}" y="${H / 2 - ((facts.length - 1) * 28) / 2 + 6 + i * 28}" text-anchor="end" font-size="18" class="soft">${esc(f)}</text>`).join("\n  ")}
</svg>
`;
}

await mkdir("projects", { recursive: true });
const keep = new Set();
const spotlight = projects.find((p) => p.spotlight);
for (const p of projects) {
  const icon = await dataUrl(p.icon);
  await writeFile(`projects/${p.id}.svg`, tile(p, icon));
  keep.add(`${p.id}.svg`);
  if (p === spotlight) {
    await writeFile(`projects/${p.id}-spotlight.svg`, spotlightTile(p, icon));
    keep.add(`${p.id}-spotlight.svg`);
  }
}
for (const f of await readdir("projects")) if (!keep.has(f)) await rm(`projects/${f}`);

// Every tile links to the project on the website, never straight to a repository.
// The spotlight app leads on a row of its own; the rest follow in rows of three, or two when that
// leaves no tile alone on the last row (four apps make a 2 × 2 grid).
const rest = projects.filter((p) => p !== spotlight);
const perRow = rest.length % 3 === 1 && rest.length % 2 === 0 ? 2 : 3;
const row = rest
  .map((p) => `  <a href="${site}/${p.id}/"><img src="./projects/${p.id}.svg" width="${perRow === 2 ? 48 : 32}%" alt="${esc(p.name)}: ${esc(p.tagline)}" /></a>`)
  .join("\n");
const lead = spotlight
  ? `<p align="center">\n  <a href="${site}/${spotlight.id}/"><img src="./projects/${spotlight.id}-spotlight.svg" width="100%" alt="${esc(spotlight.name)}${versions[spotlight.id] ? ` ${esc(versions[spotlight.id])}` : ""}: ${esc(spotlight.spotlight.title)}" /></a>\n</p>\n`
  : "";
const readme = await readFile("README.md", "utf8");
const next = readme.replace(
  /<!-- projects:start -->[\s\S]*<!-- projects:end -->/,
  `<!-- projects:start -->\n${lead}<p align="center">\n${row}\n</p>\n<!-- projects:end -->`
);
await writeFile("README.md", next);
console.log(`Wrote ${projects.length} project tiles from ${site}`);
