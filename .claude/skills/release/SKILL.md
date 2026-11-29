---
name: release
description: Publish a new version of the account-rotator plugin - pick the version, write its CHANGELOG entry, bump plugin.json, open and merge a release pull request, tag it with `claude plugin tag`, create the GitHub release, and check that an older install updates to it. Use when asked to release, publish, ship or cut a version.
---

# Release a version

Claude Code updates an installed plugin only when the `version` in `.claude-plugin/plugin.json` changes. Commits pushed without a bump reach new installs only: everyone who installed earlier stays on the commit they got, and `claude plugin update` tells them "already at the latest version". A release is that bump, with its changelog entry, tag and GitHub release. Bump the version nowhere else.

## 1. Check the tree

- On a branch cut from `origin/main`: `git fetch origin && git switch -c <branch> origin/main`. Everything merged to `main` goes out with the release.
- Nothing uncommitted. Work another session left uncommitted gets a commit of its own on its own branch first, with a message that says what it does, never in the release branch. If that session is still busy (`ListAgents`), ask the user before committing its work.
- The three checks of the README's **Develop** section pass.
- The checks ran at the Claude Code version this machine runs, as CI installs the newest: quote `claude --version` and the last line of the local `claude plugin validate .` and `claude plugin test .` in the release pull request's body.

## 2. Pick the version

The last release is `git describe --tags --abbrev=0 --match 'account-rotator--v*'`. Read `git log <last tag>..HEAD`. The new `<version>` is the last one with its patch number raised by one, keeping the `-lutso.1` suffix every tag of this fork carries: `0.5.9-lutso.1` goes to `0.5.10-lutso.1`. A minor step, and going to 1.0.0, is the user's call: ask.

## 3. Write the changelog entry

Add a section at the top of `CHANGELOG.md`, below its intro, headed as the entry below it is: `## <version> - <YYYY-MM-DD>`.

- Bullets with a bold lead-in, in the README's voice: what a user sees or does, not how the code does it. Most important first.
- Leave out refactors, tests, demo tooling and README-only edits, unless the README change is the point (a new way to do something).
- Name things as the panel and README do: **Use now**, **Usage based rotation**, **Connect**.

## 4. Bump and commit

- Set `"version"` in `.claude-plugin/plugin.json`. The entry in `.claude-plugin/marketplace.json` carries no version: keep it that way, or keep the two equal, since `claude plugin tag` refuses when they differ.
- One commit on the branch, `Release <version>`, holding the bump and the changelog entry.

Show the user the version and the entry before publishing, unless they already said to go ahead.

## 5. Publish

Write the entry's bullets and the two ways to update (step 7) to a file in the session's scratchpad. Open the release pull request and merge it when its checks are green:

```sh
git push origin <branch>
gh pr create -R lutsohealth/claude-account-rotator --title "Release <version>" --body-file <a body file>
gh pr checks <number> --watch -R lutsohealth/claude-account-rotator
gh pr merge <number> --squash -R lutsohealth/claude-account-rotator
```

Tag only after the merge, on the squash commit it made: after the switch, `git log -1 --format=%s` reads `Release <version> (#<number>)`. The switch detaches at `origin/main`, so it works in a worktree while another checkout holds `main`.

```sh
git fetch origin && git switch --detach origin/main
claude plugin tag . --push -m "account-rotator %s"
gh release create account-rotator--v<version> -R lutsohealth/claude-account-rotator --verify-tag --title "<version>" --notes-file <the bullets file>
```

`claude plugin tag` refuses while anything is uncommitted, checks the versions agree, and makes `account-rotator--v<version>`: the tag form Claude Code reads when someone pins a version range. Never move or reuse a tag; a mistake gets a new patch version.

## 6. Check that an older install updates

In a folder in the session's scratchpad, install the previous release from GitHub and update it:

```sh
T=<scratchpad>/release-check; rm -rf "$T"; mkdir -p "$T"
CLAUDE_CONFIG_DIR="$T" claude plugin marketplace add lutsohealth/claude-account-rotator
M="$T/plugins/marketplaces/claude-account-rotator"
git -C "$M" fetch -q --unshallow --tags; git -C "$M" reset -q --hard <previous tag>
CLAUDE_CONFIG_DIR="$T" claude plugin install account-rotator@claude-account-rotator
CLAUDE_CONFIG_DIR="$T" claude plugin marketplace update claude-account-rotator
CLAUDE_CONFIG_DIR="$T" claude plugin update account-rotator@claude-account-rotator
```

Expect an update to the new version, and its code under `$T/plugins/cache/claude-account-rotator/account-rotator/<version>/`. Pull the marketplace first: `claude plugin update` pulls it only sometimes (not when it was added or pulled moments before). "Already at the latest version" after the pull means the bump didn't reach GitHub: check `plugin.json` on `origin/main`.

## 7. Say where it is

- With auto-update on (in `/plugin`: **Marketplaces**, **claude-account-rotator**, **Enable auto-update**; it is off by default for this marketplace), users get it up to ten minutes after a session's first message, and their next session loads it. By hand, they run `claude plugin marketplace update claude-account-rotator`, then `claude plugin update account-rotator@claude-account-rotator`, then start a new session. Say both ways, in release notes too.
- In an issue the release fixes, link the GitHub release and say which version has the fix.

## 8. Read the release on this machine

```sh
jq -r '.plugins["account-rotator@claude-account-rotator"][0].version' ~/.claude/plugins/installed_plugins.json
```

- It prints the release: start one new session for any check that needs it.
- It prints an older version: start one session, send one message, keep the session open, and run the command again every 30 seconds for 12 minutes. "In an interactive session, after you send your first message, Claude Code waits a random delay of up to ten minutes. It then refreshes every marketplace with auto-update on and updates the plugins installed from them on disk." (https://code.claude.com/docs/en/plugins/loading#when-auto-update-runs). When it prints the release, start one new session: the open one still runs the older version.
- It still prints an older version after 12 minutes: record the readings with their times. From a shell, never in a session, run step 7's two commands, run the command above again, and start one new session. The go-ahead for release `<version>` covers this update of this machine. The way back is a revert released as the next patch version by this skill, never a moved tag.
