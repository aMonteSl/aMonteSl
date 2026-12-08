#!/usr/bin/env node
// Refreshes the live Code-XR numbers in README.md and regenerates assets/code-xr-card.svg.
// Data: VS Code Marketplace public gallery API + GitHub REST API. No dependencies (Node 18+).
//
// README placeholders look like <!--cx:key-->value<!--/cx:key--> and only the value is replaced.
// Keys: version, installs, downloads, total, rating, ratings, stars, updated.
//
// Usage:
//   node scripts/update-readme-stats.mjs                 # fetch live data
//   node scripts/update-readme-stats.mjs --data file.json # use a saved snapshot (offline testing)

import { readFile, writeFile } from "node:fs/promises";

const EXTENSION_ID = "aMonteSl.code-xr";
const REPO = "Code-XR-Project/Code-XR";
const README = new URL("../README.md", import.meta.url);
const CARD = new URL("../assets/code-xr-card.svg", import.meta.url);

async function fetchMarketplace() {
  const res = await fetch(
    "https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json;api-version=3.0-preview.1",
      },
      body: JSON.stringify({
        filters: [{ criteria: [{ filterType: 7, value: EXTENSION_ID }] }],
        flags: 914,
      }),
    },
  );
  if (!res.ok) throw new Error(`Marketplace API answered ${res.status}`);
  const json = await res.json();
  const ext = json?.results?.[0]?.extensions?.[0];
  if (!ext) throw new Error(`Extension ${EXTENSION_ID} not found`);
  const stat = (name) =>
    ext.statistics?.find((s) => s.statisticName === name)?.value ?? 0;
  return {
    version: ext.versions?.[0]?.version,
    updated: ext.versions?.[0]?.lastUpdated ?? ext.lastUpdated,
    installs: Math.round(stat("install")),
    downloads: Math.round(stat("downloadCount")),
    rating: stat("averagerating"),
    ratings: Math.round(stat("ratingcount")),
  };
}

async function fetchStars() {
  const headers = { Accept: "application/vnd.github+json" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com/repos/${REPO}`, { headers });
  if (!res.ok) {
    console.warn(`GitHub API answered ${res.status}; stars left unchanged`);
    return null;
  }
  return (await res.json()).stargazers_count ?? null;
}

const fmt = (n) => Number(n).toLocaleString("en-US");
const fmtDate = (iso) =>
  new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function renderCard(d) {
  // Deterministic "code city": building heights and lit windows never change between runs,
  // so the SVG only changes when the numbers do.
  const heights = [46, 78, 58, 112, 70, 96, 54, 130, 84, 62, 104, 74, 50, 90, 66];
  const baseY = 196;
  const buildings = heights
    .map((h, i) => {
      const x = 548 + i * 18;
      const delay = (i * 0.12).toFixed(2);
      const shade = ["#DCA293", "#C8956B", "#8C6A5E", "#EFD2BC"][i % 4];
      const windows = [];
      for (let y = baseY - h + 8; y < baseY - 8; y += 14) {
        windows.push(
          `<rect class="win" style="animation-delay:${((i * 7 + y) % 30) / 10}s" x="${x + 4}" y="${y}" width="4" height="5" rx="1"/>`,
        );
      }
      return `<g class="bld" style="animation-delay:${delay}s"><rect x="${x}" y="${baseY - h}" width="12" height="${h}" rx="2" fill="${shade}" fill-opacity="0.85"/>${windows.join("")}</g>`;
    })
    .join("\n      ");

  const stats = [
    ["INSTALLS", fmt(d.installs)],
    ["DOWNLOADS", fmt(d.total)],
    ["RATING", d.ratings ? `${Number(d.rating).toFixed(1)}★` : "—"],
    ["STARS", d.stars == null ? "—" : fmt(d.stars)],
  ]
    .map(
      ([label, value], i) => `
    <g transform="translate(${32 + i * 122},150)"><g class="stat" style="animation-delay:${(0.3 + i * 0.15).toFixed(2)}s">
      <text class="value" x="0" y="0">${esc(value)}</text>
      <text class="label" x="0" y="22">${label}</text>
    </g></g>`,
    )
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="230" viewBox="0 0 840 230" role="img" aria-labelledby="t d">
  <title id="t">Code-XR live stats</title>
  <desc id="d">Code-XR v${esc(d.version)}: ${fmt(d.installs)} installs, ${fmt(d.total)} downloads, rating ${d.rating}, ${d.stars ?? "?"} GitHub stars. Updated ${esc(d.today)}.</desc>
  <style>
    .title { font: 700 30px 'Segoe UI', Ubuntu, 'Helvetica Neue', sans-serif; fill: #EFD2BC; }
    .sub { font: 400 14px 'Segoe UI', Ubuntu, 'Helvetica Neue', sans-serif; fill: #C8956B; }
    .pill { font: 600 13px 'Fira Code', 'SFMono-Regular', Consolas, monospace; fill: #040304; }
    .value { font: 700 28px 'Fira Code', 'SFMono-Regular', Consolas, monospace; fill: #DCA293; }
    .label { font: 600 11px 'Segoe UI', Ubuntu, sans-serif; fill: #8C6A5E; letter-spacing: 2px; }
    .foot { font: 400 11px 'Fira Code', Consolas, monospace; fill: #6F544A; }
    .bld { transform-box: fill-box; transform-origin: bottom; transform: scaleY(0); animation: grow 1.1s cubic-bezier(.2,.8,.2,1) forwards; }
    .win { fill: #040304; animation: blink 3s ease-in-out infinite; }
    .stat { opacity: 0; animation: rise .7s ease-out forwards; }
    .scan { animation: scan 4.5s linear infinite; }
    .dot { animation: pulse 1.8s ease-in-out infinite; }
    @keyframes grow { to { transform: scaleY(1); } }
    @keyframes blink { 0%, 100% { fill: #040304; } 50% { fill: #EFD2BC; } }
    @keyframes rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
    @keyframes scan { from { transform: translateX(0); } to { transform: translateX(290px); } }
    @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: .25; } }
    @media (prefers-reduced-motion: reduce) {
      .bld, .stat { animation: none; transform: none; opacity: 1; }
      .win, .scan, .dot { animation: none; }
    }
  </style>
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0A0908"/>
      <stop offset="1" stop-color="#040304"/>
    </linearGradient>
    <linearGradient id="beam" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#DCA293" stop-opacity="0"/>
      <stop offset=".5" stop-color="#DCA293" stop-opacity=".35"/>
      <stop offset="1" stop-color="#DCA293" stop-opacity="0"/>
    </linearGradient>
    <clipPath id="city"><rect x="540" y="40" width="284" height="160"/></clipPath>
  </defs>
  <rect x="0.5" y="0.5" width="839" height="229" rx="14" fill="url(#bg)" stroke="#2A2220"/>

  <text class="title" x="32" y="56">Code-XR</text>
  <rect x="176" y="34" width="${22 + String(d.version).length * 8}" height="24" rx="12" fill="#DCA293"/>
  <text class="pill" x="187" y="51">v${esc(d.version)}</text>
  <text class="sub" x="32" y="84">Your codebase as a 3D city, live in VS Code.</text>
  <text class="sub" x="32" y="104" fill-opacity=".75">IEEE VISSOFT 2025 · Distinguished Artifact Award</text>
  ${stats}

  <circle class="dot" cx="38" cy="208" r="3.5" fill="#DCA293"/>
  <text class="foot" x="48" y="212">live · VS Code Marketplace + GitHub · updated ${esc(d.today)} · release ${esc(d.updatedLabel)}</text>

  <g clip-path="url(#city)">
      <rect x="540" y="196" width="284" height="2" fill="#2A2220"/>
      ${buildings}
      <rect class="scan" x="500" y="40" width="40" height="156" fill="url(#beam)"/>
  </g>
</svg>
`;
}

function replaceMarkers(readme, values) {
  let out = readme;
  for (const [key, value] of Object.entries(values)) {
    if (value == null) continue;
    const re = new RegExp(`(<!--cx:${key}-->)[\\s\\S]*?(<!--/cx:${key}-->)`, "g");
    out = out.replace(re, `$1${value}$2`);
  }
  // The typing banner is a URL, where comments can't live: keep its version in step.
  if (values.version) out = out.replace(/Code-XR\+v\d+\.\d+\.\d+/g, `Code-XR+${values.version}`);
  return out;
}

async function main() {
  const i = process.argv.indexOf("--data");
  let data;
  if (i > -1) {
    data = JSON.parse(await readFile(process.argv[i + 1], "utf8"));
  } else {
    const [market, stars] = await Promise.all([fetchMarketplace(), fetchStars()]);
    data = { ...market, stars };
  }
  if (!data.version) throw new Error("No version in data, refusing to write");

  const d = {
    ...data,
    total: data.installs + data.downloads,
    today: new Date().toISOString().slice(0, 10),
    updatedLabel: fmtDate(data.updated),
  };

  const readme = await readFile(README, "utf8");
  const next = replaceMarkers(readme, {
    version: `v${d.version}`,
    installs: fmt(d.installs),
    downloads: fmt(d.downloads),
    total: fmt(d.total),
    rating: d.ratings ? `${Number(d.rating).toFixed(1)}★` : null,
    ratings: fmt(d.ratings),
    stars: d.stars == null ? null : fmt(d.stars),
    updated: d.updatedLabel,
  });
  if (next !== readme) await writeFile(README, next);

  // Only rewrite the card when a number changed, so the daily run does not commit for the date alone.
  const card = renderCard(d);
  const old = await readFile(CARD, "utf8").catch(() => "");
  const strip = (s) => s.replace(/updated \d{4}-\d{2}-\d{2}|Updated \d{4}-\d{2}-\d{2}/g, "");
  if (strip(old) !== strip(card)) await writeFile(CARD, card);

  console.log(JSON.stringify(d));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
