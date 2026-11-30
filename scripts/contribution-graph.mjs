#!/usr/bin/env node
/**
 * Renders a monochrome contribution heatmap (light + dark) from the GitHub
 * GraphQL API into dist/. No third-party image services involved.
 *
 * Env: GH_TOKEN (a token with read:user), USER (login), optional YEARS.
 */
import { writeFileSync, mkdirSync } from "node:fs";

const USER = process.env.USER_LOGIN || "bamtad";
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
if (!TOKEN) { console.error("GH_TOKEN or GITHUB_TOKEN is required"); process.exit(1); }
if (!process.env.GH_TOKEN) console.warn("! PROFILE_TOKEN not set - private contributions will be excluded");

const to = new Date();
const from = new Date(to.getTime() - 364 * 864e5);

const query = `
query($login:String!, $from:DateTime!, $to:DateTime!) {
  user(login:$login) {
    contributionsCollection(from:$from, to:$to) {
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount weekday } }
      }
    }
  }
}`;

const res = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: { Authorization: `bearer ${TOKEN}`, "Content-Type": "application/json" },
  body: JSON.stringify({ query, variables: { login: USER, from: from.toISOString(), to: to.toISOString() } }),
});
const json = await res.json();
if (json.errors) { console.error(JSON.stringify(json.errors, null, 2)); process.exit(1); }

const cc = json.data.user.contributionsCollection;
const weeks = cc.contributionCalendar.weeks;
const total = cc.contributionCalendar.totalContributions;
const privateCount = cc.restrictedContributionsCount;

const days = weeks.flatMap((w) => w.contributionDays);
const max = Math.max(1, ...days.map((d) => d.contributionCount));
const activeDays = days.filter((d) => d.contributionCount > 0).length;

// longest streak
let streak = 0, best = 0;
for (const d of days) { if (d.contributionCount > 0) { streak++; best = Math.max(best, streak); } else streak = 0; }

const CELL = 13, GAP = 3, PAD = 28, TOP = 92;
const W = PAD * 2 + weeks.length * (CELL + GAP) - GAP;
const H = TOP + 7 * (CELL + GAP) - GAP + PAD + 26;

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

function render({ bg, fg, dim, cellBase, ink }) {
  const cells = weeks.map((w, x) =>
    w.contributionDays.map((d) => {
      const t = d.contributionCount === 0 ? 0 : 0.22 + 0.78 * Math.sqrt(d.contributionCount / max);
      const cx = PAD + x * (CELL + GAP);
      const cy = TOP + d.weekday * (CELL + GAP);
      const fill = d.contributionCount === 0 ? cellBase : ink;
      const op = d.contributionCount === 0 ? 1 : t.toFixed(3);
      return `<rect x="${cx}" y="${cy}" width="${CELL}" height="${CELL}" rx="3" fill="${fill}" fill-opacity="${op}"><title>${d.date}: ${d.contributionCount}</title></rect>`;
    }).join("")
  ).join("");

  // month labels
  let lastMonth = -1;
  const labels = weeks.map((w, x) => {
    const first = w.contributionDays[0];
    if (!first) return "";
    const m = new Date(first.date).getUTCMonth();
    if (m === lastMonth) return "";
    lastMonth = m;
    const cx = PAD + x * (CELL + GAP);
    return `<text x="${cx}" y="${TOP - 10}" font-size="10" letter-spacing="1.6" fill="${dim}">${MONTHS[m].toUpperCase()}</text>`;
  }).join("");

  const stat = (x, value, label) => `
    <text x="${x}" y="46" font-size="26" font-weight="700" fill="${fg}" letter-spacing="-0.5">${value}</text>
    <text x="${x}" y="64" font-size="9.5" letter-spacing="2.2" fill="${dim}">${label}</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${total} contributions in the last year">
  <rect width="${W}" height="${H}" fill="${bg}"/>
  <g font-family="ui-sans-serif, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif">
    ${stat(PAD, total, "CONTRIBUTIONS · 12 MONTHS")}
    ${stat(PAD + 250, activeDays, "ACTIVE DAYS")}
    ${stat(PAD + 400, best, "LONGEST STREAK")}
    ${labels}
    ${cells}
    <text x="${PAD}" y="${H - 16}" font-size="10" letter-spacing="1.4" fill="${dim}">${privateCount} OF THESE ARE PRIVATE CONTRIBUTIONS</text>
  </g>
</svg>`;
}

mkdirSync("dist", { recursive: true });
writeFileSync("dist/contributions-dark.svg", render({ bg: "#0a0a0a", fg: "#ffffff", dim: "#6a6a6a", cellBase: "#1c1c1c", ink: "#ffffff" }));
writeFileSync("dist/contributions.svg",      render({ bg: "#ffffff", fg: "#0a0a0a", dim: "#8a8a8a", cellBase: "#ebebeb", ink: "#0a0a0a" }));
console.log(`ok: ${total} contributions (${privateCount} private), ${activeDays} active days, longest streak ${best}`);
