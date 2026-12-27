// Rewrites the "Recently active" list in README.md with the latest pushed public repos.
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const START = "<!-- RECENT_REPOS:START -->";
const END = "<!-- RECENT_REPOS:END -->";
const LIMIT = 5;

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
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
