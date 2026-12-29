// Rewrites the "Recently active" list in README.md with the latest pushed public repos,
// and the numbers under "GitHub Stats" in the terminal SVGs.
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const START = "<!-- RECENT_REPOS:START -->";
const END = "<!-- RECENT_REPOS:END -->";
const LIMIT = 5;
const SVGS = ["dark", "light", "mobile-dark", "mobile-light"].map((n) => `assets/terminal-${n}.svg`);

export function renderList(repos, owner) {
  return repos
    .filter((r) => !r.fork && !r.archived && !r.private && r.name.toLowerCase() !== owner.toLowerCase())
    .sort((a, b) => b.pushed_at.localeCompare(a.pushed_at))
    .slice(0, LIMIT)
    .map((r) => {
      const date = new Date(r.pushed_at).toLocaleDateString("en-US", {
        month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
      });
      return `- [${r.name}](${r.html_url}) (*${date}*)`;
    })
    .join("\n");
}

export function replaceSection(readme, list) {
  const start = readme.indexOf(START);
  const end = readme.indexOf(END);
  if (start === -1 || end < start) throw new Error("RECENT_REPOS markers not found in README.md");
  return `${readme.slice(0, start + START.length)}\n${list}\n${readme.slice(end)}`;
}

// Swaps one number and re-pads its dots so the right edge stays aligned.
export function setStat(svg, id, value) {
  const text = String(value);
  const pattern = new RegExp(`(id="${id}-dots">)[ .]*(</tspan><tspan class="v" id="${id}" data-width="(\\d+)">)[^<]*`);
  if (!pattern.test(svg)) throw new Error(`Stat "${id}" not found in SVG`);
  return svg.replace(pattern, (_, open, mid, width) => `${open} ${".".repeat(Math.max(1, width - text.length))} ${mid}${text}`);
}

async function fetchStats(owner) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      query: `query($login: String!) { user(login: $login) {
        repositories(privacy: PUBLIC, ownerAffiliations: OWNER) { totalCount }
        followers { totalCount }
        contributionsCollection { contributionCalendar { totalContributions } }
      } }`,
      variables: { login: owner },
    }),
  });
  const { data, errors } = await res.json();
  if (!data?.user) throw new Error(`GitHub stats query failed: ${JSON.stringify(errors ?? res.status)}`);
  return {
    repos: data.user.repositories.totalCount,
    followers: data.user.followers.totalCount,
    contributions: data.user.contributionsCollection.contributionCalendar.totalContributions,
  };
}

async function main() {
  const owner = process.env.GITHUB_REPOSITORY_OWNER;
  if (!owner) throw new Error("GITHUB_REPOSITORY_OWNER is not set");
  const res = await fetch(`https://api.github.com/users/${owner}/repos?sort=pushed&per_page=100`, {
    headers: {
      Accept: "application/vnd.github+json",
      ...(process.env.GITHUB_TOKEN && { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }),
    },
  });
  if (!res.ok) throw new Error(`GitHub API returned ${res.status}`);
  const list = renderList(await res.json(), owner);
  if (!list) throw new Error("No repositories to list; README.md left unchanged");
  await writeFile("README.md", replaceSection(await readFile("README.md", "utf8"), list));

  const stats = await fetchStats(owner);
  for (const file of SVGS) {
    let svg = await readFile(file, "utf8");
    for (const [id, value] of Object.entries(stats)) svg = setStat(svg, id, value);
    await writeFile(file, svg);
  }
  console.log("Stats:", stats);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
