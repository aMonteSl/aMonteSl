#!/usr/bin/env node
// Puts the Platane/snk contribution snake inside a padded, rounded card.
// snk's viewBox is tight: the snake leaves the grid (one row above it, one column
// past its right edge) and touches the image border, so it looks like it escapes.
// This widens the viewBox and draws a background card large enough for the
// whole path and the progress bar.
//
// Usage: node scripts/frame-snake.mjs <file.svg> <background> <border>

import { readFile, writeFile } from "node:fs/promises";

const [file, background = "#040304", border = "#2A2220"] = process.argv.slice(2);
if (!file) {
  console.error("Usage: frame-snake.mjs <file.svg> [background] [border]");
  process.exit(1);
}

const PAD = 24;
let svg = await readFile(file, "utf8");
if (svg.includes('data-framed="true"')) {
  console.log(`${file}: already framed`);
  process.exit(0);
}

const m = svg.match(/viewBox="(-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+)"/);
if (!m) throw new Error(`${file}: no viewBox found`);
const [x, y, w, h] = m.slice(1).map(Number);
const nx = x - PAD;
const ny = y - PAD;
const nw = w + PAD * 2;
const nh = h + PAD * 2;

svg = svg
  .replace(m[0], `viewBox="${nx} ${ny} ${nw} ${nh}" data-framed="true"`)
  .replace(/(<svg[^>]*?) width="[\d.]+"/, `$1 width="${nw}"`)
  .replace(/(<svg[^>]*?) height="[\d.]+"/, `$1 height="${nh}"`)
  .replace(
    "</style>",
    `</style><rect x="${nx + 1}" y="${ny + 1}" width="${nw - 2}" height="${nh - 2}" rx="16" ry="16" fill="${background}" stroke="${border}" stroke-width="1.5"/>`,
  );

await writeFile(file, svg);
console.log(`${file}: viewBox ${nx} ${ny} ${nw} ${nh}`);
