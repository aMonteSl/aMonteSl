#!/usr/bin/env node
// Generates self-hosted GitHub cards for the profile README, replacing the
// third-party github-readme-stats instance (which went down):
//   assets/github-stats.svg   profile numbers
//   assets/top-langs.svg      most used languages across owned, non-fork repos
//   assets/pin-<name>.svg     one card per featured repository
// Data comes from the GitHub GraphQL API (GITHUB_TOKEN is enough in Actions).
//
// Usage:
//   GITHUB_TOKEN=... node scripts/generate-github-cards.mjs
//   node scripts/generate-github-cards.mjs --data snapshot.json   # offline render

import { readFile, writeFile, mkdir } from "node:fs/promises";

const USER = "aMonteSl";
const PINNED = [
  ["Code-XR-Project", "Code-XR"],
  [USER, "StepByStep"],
  [USER, "GreenHouse"],
  [USER, "Shell"],
  [USER, "License_plate_detector"],
  [USER, "aMonteSl.github.io"],
];
// Used when a repository has no description on GitHub.
const FALLBACK_DESCRIPTIONS = {
  "aMonteSl.github.io": "Personal portfolio: Next.js, TypeScript and Tailwind CSS, deployed on GitHub Pages.",
};
// Generated or markup-only code (Doxygen HTML, LaTeX CVs) would otherwise top the language chart.
const EXCLUDED_LANGUAGES = new Set(["HTML", "TeX", "CSS", "Makefile"]);
const ASSETS = new URL("../assets/", import.meta.url);
const PALETTE = ["#DCA293", "#EFD2BC", "#C8956B", "#8C6A5E", "#A97E62", "#E8B89A", "#6F544A", "#D2B6A1"];
const FONT = "'Segoe UI', Ubuntu, 'Helvetica Neue', sans-serif";
const MONO = "'Fira Code', 'SFMono-Regular', Consolas, monospace";

const esc = (s) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmt = (n) => Number(n ?? 0).toLocaleString("en-US");
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");

async function gql(query, variables) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("GITHUB_TOKEN is required");
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GraphQL: ${JSON.stringify(json.errors ?? json)}`);
  return json.data;
}

async function fetchData() {
  const year = new Date().getUTCFullYear();
  const user = (
    await gql(
      `query($login: String!, $from: DateTime!) {
        user(login: $login) {
          name
          followers { totalCount }
          pullRequests { totalCount }
          issues { totalCount }
          contributionsCollection { contributionCalendar { totalContributions } }
          thisYear: contributionsCollection(from: $from) { totalCommitContributions }
          repositories(ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC, first: 100) {
            totalCount
            nodes {
              stargazerCount
              languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
                edges { size node { name } }
              }
            }
          }
        }
      }`,
      { login: USER, from: `${year}-01-01T00:00:00Z` },
    )
  ).user;

  const langs = {};
  let stars = 0;
  for (const repo of user.repositories.nodes) {
    stars += repo.stargazerCount;
    for (const e of repo.languages.edges) if (!EXCLUDED_LANGUAGES.has(e.node.name)) langs[e.node.name] = (langs[e.node.name] ?? 0) + e.size;
  }

  const pins = [];
  for (const [owner, name] of PINNED) {
    const { repository: r } = await gql(
      `query($owner: String!, $name: String!) {
        repository(owner: $owner, name: $name) {
          nameWithOwner name description stargazerCount forkCount
          primaryLanguage { name }
        }
      }`,
      { owner, name },
    );
    if (r) pins.push({ owner, name: r.name, description: r.description, stars: r.stargazerCount, forks: r.forkCount, language: r.primaryLanguage?.name });
  }

  return {
    year,
    stats: {
      stars,
      contributions: user.contributionsCollection.contributionCalendar.totalContributions,
      commits: user.thisYear.totalCommitContributions,
      prs: user.pullRequests.totalCount,
      issues: user.issues.totalCount,
      repos: user.repositories.totalCount,
      followers: user.followers.totalCount,
    },
    langs,
    pins,
  };
}

const style = (extra = "") => `<style>
    .t { font: 700 18px ${FONT}; fill: #EFD2BC; }
    .l { font: 400 13px ${FONT}; fill: #C8956B; }
    .v { font: 700 14px ${MONO}; fill: #DCA293; }
    .s { font: 400 12px ${FONT}; fill: #A97E62; }
    .row { opacity: 0; animation: in .6s ease-out forwards; }
    @keyframes in { from { opacity: 0; transform: translateX(-6px); } to { opacity: 1; transform: none; } }
    ${extra}
    @media (prefers-reduced-motion: reduce) { .row, .bar { animation: none; opacity: 1; transform: none; } }
  </style>`;

const frame = (w, h) =>
  `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="12" fill="#0A0807" stroke="#2A2220"/>`;

// Small monochrome icons (16x16 paths drawn by hand: star, commit dot, PR arrows, repo book, people).
const ICONS = {
  star: "M8 1.5l1.9 4 4.4.5-3.3 3 .9 4.3L8 11.2 4.1 13.3l.9-4.3-3.3-3 4.4-.5z",
  pulse: "M1 8h3l2-5 4 10 2-5h3",
  commit: "M8 5a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM1 8h4M11 8h4",
  pr: "M4 2v12M12 6v8M4 4a2 2 0 1 0 0-.01M12 4l-2-2M12 4l-2 2M12 4H9",
  issue: "M8 2a6 6 0 1 1 0 12A6 6 0 0 1 8 2zM8 5v4M8 11v.5",
  repo: "M3 2h9a1 1 0 0 1 1 1v10H4a1 1 0 0 0-1 1zM3 2v12M6 13v2l1-.7 1 .7v-2",
  people: "M6 7a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM1.5 14c0-2.5 2-4.5 4.5-4.5s4.5 2 4.5 4.5M11 2.5a2.5 2.5 0 0 1 0 4.5M12.5 9.8c1.3.6 2 2 2 4.2",
  fork: "M5 3a1.5 1.5 0 1 0 0 .01M11 3a1.5 1.5 0 1 0 0 .01M8 13a1.5 1.5 0 1 0 0 .01M5 4.5v1.5c0 1 1 2 3 2s3-1 3-2V4.5M8 8v3.5",
};
const icon = (name, x, y, color = "#DCA293") =>
  `<path d="${ICONS[name]}" transform="translate(${x},${y})" fill="none" stroke="${color}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`;

function statsCard({ stats, year }) {
  const rows = [
    ["star", "Total stars earned", stats.stars],
    ["pulse", "Contributions (last year)", stats.contributions],
    ["commit", `Commits in ${year}`, stats.commits],
    ["pr", "Pull requests", stats.prs],
    ["issue", "Issues", stats.issues],
    ["repo", "Public repositories", stats.repos],
    ["people", "Followers", stats.followers],
  ];
  const W = 460, H = 230;
  const body = rows
    .map(([ic, label, value], i) => {
      const y = 66 + i * 23;
      return `<g class="row" style="animation-delay:${(0.1 + i * 0.08).toFixed(2)}s">${icon(ic, 26, y - 12)}<text class="l" x="52" y="${y}">${esc(label)}</text><text class="v" x="${W - 28}" y="${y}" text-anchor="end">${fmt(value)}</text></g>`;
    })
    .join("\n  ");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="GitHub stats for ${USER}">
  ${style()}
  ${frame(W, H)}
  <text class="t" x="26" y="36">Adrián's GitHub stats</text>
  ${body}
</svg>
`;
}

function langsCard({ langs }) {
  const entries = Object.entries(langs).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((s, [, v]) => s + v, 0) || 1;
  const top = entries.slice(0, 8);
  const W = 460, H = 230, barX = 26, barW = W - 52;
  let x = barX;
  const bar = top
    .map(([name, size], i) => {
      const w = Math.max(2, (size / total) * barW);
      const seg = `<rect x="${x.toFixed(1)}" y="52" width="${w.toFixed(1)}" height="10" fill="${PALETTE[i % PALETTE.length]}"/>`;
      x += w;
      return seg;
    })
    .join("");
  const list = top
    .map(([name, size], i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const lx = 26 + col * 214, ly = 98 + row * 30;
      return `<g class="row" style="animation-delay:${(0.3 + i * 0.07).toFixed(2)}s"><circle cx="${lx + 5}" cy="${ly - 4}" r="5" fill="${PALETTE[i % PALETTE.length]}"/><text class="l" x="${lx + 18}" y="${ly}">${esc(name)}</text><text class="v" x="${lx + 196}" y="${ly}" text-anchor="end">${((size / total) * 100).toFixed(1)}%</text></g>`;
    })
    .join("\n  ");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Most used languages">
  ${style(`.bar { transform-origin: ${barX}px 0; transform: scaleX(0); animation: grow 1.2s cubic-bezier(.2,.8,.2,1) forwards; }
    @keyframes grow { to { transform: scaleX(1); } }`)}
  ${frame(W, H)}
  <text class="t" x="26" y="36">Most used languages</text>
  <clipPath id="bc"><rect x="${barX}" y="52" width="${barW}" height="10" rx="5"/></clipPath>
  <rect x="${barX}" y="52" width="${barW}" height="10" rx="5" fill="#1A1513"/>
  <g clip-path="url(#bc)"><g class="bar">${bar}</g></g>
  ${list}
</svg>
`;
}

function wrap(text, max, lines) {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  const out = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > max) {
      out.push(cur.trim());
      cur = w;
      if (out.length === lines) break;
    } else cur += " " + w;
  }
  if (out.length < lines && cur.trim()) out.push(cur.trim());
  if (out.length === lines && words.join(" ").length > out.join(" ").length) out[lines - 1] = out[lines - 1].replace(/.{0,2}$/, "…");
  return out;
}

function pinCard(p, i) {
  const W = 400, H = 130;
  const title = p.owner === USER ? p.name : `${p.owner}/${p.name}`;
  const desc = wrap(p.description || FALLBACK_DESCRIPTIONS[p.name] || "", 60, 2)
    .map((line, k) => `<text class="s" x="22" y="${66 + k * 18}">${esc(line)}</text>`)
    .join("");
  const lang = p.language
    ? `<circle cx="28" cy="${H - 24}" r="5" fill="${PALETTE[i % PALETTE.length]}"/><text class="l" x="40" y="${H - 20}">${esc(p.language)}</text>`
    : "";
  const lx = p.language ? 50 + p.language.length * 7.5 : 22;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)} repository">
  ${style(`.card { opacity: 0; animation: in .6s ease-out ${(i * 0.12).toFixed(2)}s forwards; }`)}
  <g class="card">
  ${frame(W, H)}
  ${icon("repo", 22, 21)}
  <text class="t" x="46" y="35" style="font-size:16px">${esc(title)}</text>
  ${desc}
  ${lang}
  ${icon("star", lx, H - 32)}<text class="l" x="${lx + 22}" y="${H - 20}">${fmt(p.stars)}</text>
  ${icon("fork", lx + 56, H - 32)}<text class="l" x="${lx + 78}" y="${H - 20}">${fmt(p.forks)}</text>
  </g>
</svg>
`;
}

async function writeIfChanged(name, content) {
  const url = new URL(name, ASSETS);
  const old = await readFile(url, "utf8").catch(() => "");
  if (old !== content) {
    await writeFile(url, content);
    console.log(`wrote assets/${name}`);
  }
}

const i = process.argv.indexOf("--data");
const data = i > -1 ? JSON.parse(await readFile(process.argv[i + 1], "utf8")) : await fetchData();
await mkdir(ASSETS, { recursive: true });
await writeIfChanged("github-stats.svg", statsCard(data));
await writeIfChanged("top-langs.svg", langsCard(data));
for (const [k, p] of data.pins.entries()) await writeIfChanged(`pin-${slug(p.name)}.svg`, pinCard(p, k));
