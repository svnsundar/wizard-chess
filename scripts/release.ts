/**
 * Release helper for the Home Assistant app, used by .github/workflows/release.yml.
 *
 * Versions are calendar versions, YEAR.MONTH.N (like Home Assistant's own): the first
 * release in December 2026 is 2026.12.0, the next 2026.12.1, and January starts again
 * at 2027.1.0. Every merge to main is a release, so there is nothing to decide per
 * change, and the number says how recent a build is. Git tags are `v` + the version.
 *
 *   bun scripts/release.ts next            prints the next version
 *   bun scripts/release.ts apply <version> writes it into the app's config.yaml and
 *                                          adds the merged changes to its CHANGELOG.md
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const APP_DIR = 'home-assistant-app';

/** The next calendar version after the given git tags, for a release made at `now` (UTC). */
export function nextVersion(tags: string[], now: Date): string {
  const prefix = `${now.getUTCFullYear()}.${now.getUTCMonth() + 1}.`;
  let n = -1;
  for (const tag of tags) {
    const m = /^v?(\d+\.\d+)\.(\d+)$/.exec(tag.trim());
    if (m && `${m[1]}.` === prefix) n = Math.max(n, Number(m[2]));
  }
  return `${prefix}${n + 1}`;
}

/** config.yaml with its `version:` line set to `version`. */
export function setConfigVersion(yaml: string, version: string): string {
  const re = /^version:.*$/m;
  if (!re.test(yaml)) throw new Error('config.yaml has no version line');
  return yaml.replace(re, `version: "${version}"`);
}

/**
 * One changelog line per change merged since the last release, from first-parent
 * commits on main: a pull request merge becomes "Its title (#12)", a squash or direct
 * commit its subject. The workflow's own release commits are left out.
 */
export function changeLines(commits: { subject: string; body: string }[]): string[] {
  const out: string[] = [];
  for (const { subject, body } of commits) {
    if (/^Release v\d/.test(subject)) continue;
    const pr = /^Merge pull request #(\d+)/.exec(subject);
    if (pr) {
      const title = body.split('\n').find((l) => l.trim())?.trim();
      out.push(title ? `${title} (#${pr[1]})` : `Pull request #${pr[1]}`);
    } else if (!/^Merge (branch|remote-tracking)/.test(subject)) {
      out.push(subject.trim());
    }
  }
  return out;
}

/** CHANGELOG.md with a section for `version` added at the top, under its heading. */
export function prependChangelog(changelog: string, version: string, lines: string[]): string {
  const entry = `## ${version}\n\n${(lines.length ? lines : ['Maintenance release']).map((l) => `- ${l}`).join('\n')}\n`;
  const heading = /^# .*\n+/.exec(changelog);
  if (!heading) return `# Changelog\n\n${entry}\n${changelog}`;
  return changelog.slice(0, heading[0].length) + entry + '\n' + changelog.slice(heading[0].length);
}

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

function commitsSinceLastRelease(): { subject: string; body: string }[] {
  let range = 'HEAD';
  try {
    range = `${git('describe', '--tags', '--abbrev=0', '--match', 'v*').trim()}..HEAD`;
  } catch {
    // no release yet: everything on main counts, but keep the first entry short
    return [{ subject: 'First release as a Home Assistant app', body: '' }];
  }
  const raw = git('log', '--first-parent', '--format=%s%x1f%b%x1e', range);
  return raw
    .split('\x1e')
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => {
      const [subject = '', body = ''] = r.split('\x1f');
      return { subject, body };
    });
}

function main(argv: string[]) {
  const [cmd, version] = argv;
  if (cmd === 'next') {
    const tags = git('tag', '--list', 'v*').split('\n').filter(Boolean);
    console.log(nextVersion(tags, new Date()));
  } else if (cmd === 'apply' && version) {
    const config = join(APP_DIR, 'config.yaml');
    writeFileSync(config, setConfigVersion(readFileSync(config, 'utf8'), version));
    const changelog = join(APP_DIR, 'CHANGELOG.md');
    writeFileSync(changelog, prependChangelog(readFileSync(changelog, 'utf8'), version, changeLines(commitsSinceLastRelease())));
  } else {
    console.error('usage: bun scripts/release.ts next | apply <version>');
    process.exit(2);
  }
}

if ((import.meta as { main?: boolean }).main) main(process.argv.slice(2));
