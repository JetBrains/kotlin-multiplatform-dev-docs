// Picks a technical-writer reviewer for a PR.
//
// The rule, in order:
//   1. Who owns the changed files, per .github/twr-owners.json?
//   2. Drop the author, anyone in `neverAssign`, and anyone excluded by /reassign.
//   3. An owner is left -> assign one of them (at random if several).
//      No owner is left -> assign a random writer from the GitHub team.
//
// There is no scoring and no notion of who is busy. Ownership and randomness are the
// only inputs. Vacation handling is deliberately not here yet — see START-HERE.md.
//
// Env: GH_TOKEN, PR_NUMBER, DRY_RUN, FORCE, EXCLUDE, TEAM_SLUG.

import { readFile, appendFile } from 'node:fs/promises';

const API = 'https://api.github.com';
const SLUG = process.env.GITHUB_REPOSITORY ?? 'JetBrains/kotlin-multiplatform-dev-docs';
const PR = Number(process.env.PR_NUMBER);
const DRY_RUN = process.env.DRY_RUN === '1';
const FORCE = process.env.FORCE === '1';
const EXCLUDED = new Set(
    (process.env.EXCLUDE ?? '').split(',').map((s) => s.trim()).filter(Boolean));

const OWNERS_FILE = '.github/twr-owners.json';

const out = [];
const say = (line) => { console.log(line); out.push(line); };

async function finish() {
    if (process.env.GITHUB_STEP_SUMMARY) {
        await appendFile(process.env.GITHUB_STEP_SUMMARY, out.join('\n') + '\n');
    }
    process.exit(0);
}

// ------------------------------------------------------------------ GitHub

const authHeaders = () => ({
    Authorization: `Bearer ${process.env.GH_TOKEN}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
});

async function api(path, { method = 'GET', body } = {}) {
    const res = await fetch(API + path, {
        method,
        headers: { ...authHeaders(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${await res.text()}`);
    return res.status === 204 ? null : await res.json();
}

async function paginate(path) {
    const all = [];
    let url = `${API}${path}${path.includes('?') ? '&' : '?'}per_page=100`;
    while (url) {
        const res = await fetch(url, { headers: authHeaders(), signal: AbortSignal.timeout(20000) });
        if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
        all.push(...(await res.json()));
        url = (res.headers.get('link') ?? '').match(/<([^>]+)>;\s*rel="next"/)?.[1] ?? null;
    }
    return all;
}

// ------------------------------------------------------------------ owners
//
// .github/twr-owners.json: { "rules": [ { "path": ..., "owners": [...] } ] }.
// The list is ordered; for one file the last matching rule wins. Across the PR's files
// every matched owner is collected. Path patterns follow CODEOWNERS conventions.

function patternToRegExp(pattern) {
    let p = pattern;
    const anchored = p.startsWith('/');
    if (anchored) p = p.slice(1);
    if (p.endsWith('/')) p = p.slice(0, -1);

    const body = p
        .split('/')
        .map((seg) => seg === '**'
            ? '\u0000'                                  // placeholder, resolved below
            : seg.replace(/[.+^${}()|[\]\\]/g, '\\$&')  // escape regex metacharacters
                .replace(/\*/g, '[^/]*')
                .replace(/\?/g, '[^/]'))
        .join('/')
        .replace(/\u0000\//g, '(?:.*/)?')
        .replace(/\/?\u0000/g, '(?:/.*)?');

    return new RegExp((anchored ? '^' : '(?:^|.*/)') + body + '(?:/.*)?$');
}

async function loadOwners() {
    let raw;
    try {
        raw = await readFile(OWNERS_FILE, 'utf8');
    } catch {
        console.warn(`owners: no ${OWNERS_FILE}, every PR gets a random writer`);
        return { rules: [], neverAssign: [] };
    }

    let doc;
    try {
        doc = JSON.parse(raw);
    } catch (err) {
        // Better to assign at random than to fail the run over a stray comma.
        say(`⚠️ \`${OWNERS_FILE}\` is not valid JSON (${err.message}) — ignoring it.`);
        return { rules: [], neverAssign: [] };
    }

    if (!Array.isArray(doc.rules)) {
        say(`⚠️ \`${OWNERS_FILE}\` has no \`rules\` array — ignoring it.`);
        return { rules: [], neverAssign: [] };
    }

    const neverAssign = (Array.isArray(doc.neverAssign) ? doc.neverAssign : [])
        .filter((l) => typeof l === 'string' && l.trim())
        .map((l) => l.trim().replace(/^@/, ''));

    const rules = [];
    doc.rules.forEach((rule, i) => {
        const where = `${OWNERS_FILE} rules[${i}]`;
        if (typeof rule?.path !== 'string' || !rule.path.trim()) {
            say(`⚠️ ${where}: missing \`path\` — skipped.`);
            return;
        }
        const logins = (Array.isArray(rule.owners) ? rule.owners : [])
            .filter((l) => typeof l === 'string' && l.trim())
            .map((l) => l.trim().replace(/^@/, ''));
        if (!logins.length) {
            say(`⚠️ ${where} (\`${rule.path}\`): no owners — skipped.`);
            return;
        }
        try {
            rules.push({ pattern: rule.path, re: patternToRegExp(rule.path), logins });
        } catch (err) {
            say(`⚠️ ${where}: \`${rule.path}\` is not a usable pattern (${err.message}) — skipped.`);
        }
    });

    console.log(`owners: ${rules.length} rule(s) from ${OWNERS_FILE}`
        + (neverAssign.length ? `, ${neverAssign.length} never-assign` : ''));
    return { rules, neverAssign };
}

function ownersOf(rules, path) {
    for (let i = rules.length - 1; i >= 0; i--) {
        if (rules[i].re.test(path)) return rules[i];
    }
    return null;
}

// -------------------------------------------------------------------- main

const pr = await api(`/repos/${SLUG}/pulls/${PR}`);
const files = await paginate(`/repos/${SLUG}/pulls/${PR}/files`);
const paths = files.map((f) => f.filename);
const author = pr.user.login;

// ---- a re-roll drops whoever is on the PR now, and never picks them again ----
if (FORCE) {
    const current = [...new Set([
        ...pr.requested_reviewers.map((r) => r.login),
        ...pr.assignees.map((a) => a.login),
    ])];
    for (const login of current) EXCLUDED.add(login);
    if (current.length) {
        say(`Re-roll: dropping ${current.map((l) => '@' + l).join(', ')}.`);
        if (!DRY_RUN) {
            await api(`/repos/${SLUG}/pulls/${PR}/requested_reviewers`,
                { method: 'DELETE', body: { reviewers: current } });
            for (const login of current) {
                await api(`/repos/${SLUG}/issues/${PR}/assignees`,
                    { method: 'DELETE', body: { assignees: [login] } });
            }
        }
    }
}

const org = SLUG.split('/')[0];
const members = await paginate(`/orgs/${org}/teams/${process.env.TEAM_SLUG}/members`);
const team = new Set(members.map((m) => m.login));
console.log(`team ${process.env.TEAM_SLUG}: ${members.length} members`);

// ---- should we touch this PR at all? ----
if (!FORCE) {
    const labels = pr.labels.map((l) => l.name.toLowerCase());
    const changed = files.reduce((n, f) => n + f.additions + f.deletions, 0);
    const docsOnly = files.every((f) => /\.(md|topic|txt)$/i.test(f.filename));

    const reason =
        pr.draft ? 'PR is a draft'
            : !team.has(author) ? `author @${author} is not on the TWr team`
                : pr.user.type === 'Bot' ? 'bot-authored PR'
                    : labels.includes('no-auto-review') ? 'label no-auto-review'
                        : labels.includes('release') ? 'label release'
                            : /^(release|rc|hotfix)\//.test(pr.head.ref) ? `release branch ${pr.head.ref}`
                                : /^(release\b|\[release\])/i.test(pr.title) ? `release-looking title: ${pr.title}`
                                    : pr.requested_reviewers.length
                                        ? `already assigned to ${pr.requested_reviewers.map((r) => '@' + r.login).join(', ')}`
                                        : (changed <= 3 && docsOnly) ? `one-liner (${changed} changed lines, docs only)`
                                            : null;

    if (reason) { say(`**Skipped:** ${reason}`); await finish(); }
}

// ---- the owners file ----
const { rules: ownerRules, neverAssign } = await loadOwners();
const never = new Set(neverAssign);

// ---- who could review ----
const blocked = [...never].filter((l) => team.has(l));
const eligible = [...team].filter((login) =>
    login !== author && !EXCLUDED.has(login) && !never.has(login));

// ---- who owns the changed files ----
const ownerHits = new Map();        // login -> the paths in this PR they own
for (const path of paths) {
    const rule = ownersOf(ownerRules, path);
    if (!rule) continue;
    for (const login of rule.logins) {
        if (!ownerHits.has(login)) ownerHits.set(login, []);
        ownerHits.get(login).push(path);
    }
}

// An owner who has left the team, or who is the author, cannot be assigned.
const eligibleOwners = [...ownerHits.keys()].filter((l) => eligible.includes(l));
const unknownOwners = [...ownerHits.keys()].filter((l) => !team.has(l));

const pool = eligibleOwners.length ? eligibleOwners : eligible;
const basis = eligibleOwners.length ? 'owner of the changed files' : 'random (no owner available)';

if (pool.length === 0) {
    say('**No reviewer available.** Nobody on the team is eligible for this PR.');
    if (!DRY_RUN) {
        await api(`/repos/${SLUG}/issues/${PR}/labels`,
            { method: 'POST', body: { labels: ['needs-reviewer'] } });
    }
    await finish();
}

const pick = pool[Math.floor(Math.random() * pool.length)];

// ---- report ----
say(`### Reviewer: @${pick}`);
say(`Chosen as: **${basis}**${pool.length > 1 ? ` — at random from ${pool.length}` : ''}`);

if (ownerHits.has(pick)) {
    const owned = ownerHits.get(pick);
    const shown = owned.slice(0, 5).map((p) => `\`${p}\``).join(', ');
    say(`\nOwns ${owned.length} of ${paths.length} changed file(s): ${shown}${owned.length > 5 ? ', …' : ''}`);
} else if (ownerHits.size) {
    say(`\nOwners of these files could not be assigned: ${[...ownerHits.keys()].map((l) => '@' + l).join(', ')}`);
} else if (ownerRules.length) {
    say(`\nNo owner is listed for the changed files.`);
}
if (unknownOwners.length) {
    say(`\n⚠️ Listed in ${OWNERS_FILE} but not on the team: ${unknownOwners.map((l) => '@' + l).join(', ')}`);
}
if (blocked.length) {
    say(`\nNever auto-assigned (\`neverAssign\`): ${blocked.map((l) => '@' + l).join(', ')}`);
}

// Always stated, so a run that read an old or empty owners file is obvious at a glance
// rather than looking like a bug in the picking.
say(`\n<sub>Read ${ownerRules.length} rule(s) and ${neverAssign.length} \`neverAssign\` entr`
    + `${neverAssign.length === 1 ? 'y' : 'ies'} from \`${OWNERS_FILE}\`. `
    + `Team \`${process.env.TEAM_SLUG}\`: ${team.size} member(s), ${eligible.length} eligible here.</sub>`);

if (DRY_RUN) {
    say('\n_Dry run — nobody was assigned._');
    await finish();
}

await api(`/repos/${SLUG}/pulls/${PR}/requested_reviewers`,
    { method: 'POST', body: { reviewers: [pick] } });
await api(`/repos/${SLUG}/issues/${PR}/assignees`,
    { method: 'POST', body: { assignees: [pick] } });

await finish();
