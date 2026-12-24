---
name: release
description: Make a Dummy Detector release - bump the version with npm version, push the tag, follow the GitHub Release run that publishes the app image to ghcr.io, and confirm the GitHub Release. Use this whenever the user asks to release, ship, publish, tag or cut a version ("make a release", "ship 0.3.0", "push a patch release", "release what we have", "update the servers"), or asks what the next release would contain. Not for an ordinary push to main, which only runs the checks.
---

# Make a release

A release reaches other people. The tag starts `.github/workflows/release.yml`:

1. the checks (type check, tests, both builds);
2. the app image on `ghcr.io/xtimpact/dummy-detection` for amd64 and arm64, tagged `X.Y.Z`, `X.Y` and `latest`;
3. a GitHub Release whose notes are the commit titles since the previous tag.

Every hosted server that follows `latest` or `X.Y` switches to the new image within 15 minutes, by
itself (`docs/hosting.md`, "Making a release"). So make a release only when the user asked for one.
Confirm the version and the contents with them before tagging, unless they already named both (for
example "release 0.2.2 with the soak fix").

## 1. Preflight

```powershell
node .claude/skills/release/scripts/preflight.mjs
```

It changes nothing. It fetches from GitHub, then checks:

- the branch is `main` and the working tree is clean;
- `main` is not behind `origin/main` (Dependabot or other pull requests merged on GitHub);
- `package.json` and the last tag agree;
- there is something to release;
- the Checks run of this commit on GitHub passed.

It also lists the commits that become the release notes. Fix whatever it reports under **Fix
first**. Don't commit, stash or throw away the user's uncommitted changes on your own: ask what
belongs in the release.

Then run the checks locally too, since a failing check costs a version number:

```powershell
npm run typecheck
```

```powershell
npm test
```

```powershell
npm run build
```

```powershell
npm run build:server
```

## 2. Pick the version

The project is before 1.0:

- `patch` (0.2.1 → 0.2.2): fixes, wording, dependency upgrades, docs, nothing new to see.
- `minor` (0.2.2 → 0.3.0): a new panel, mechanic, column, setting or boss, or a change in what
  numbers mean. Stored reports are analyzed again anyway, so an engine change needs no special bump.
- `1.0.0` or any other exact version: only when the user says so (`npm version 1.0.0 -m "Release %s"`).

The release notes are the commit titles, as they are. If a title would read badly on the Releases
page, say so before tagging. Pushed commits are not rewritten.

Show the user the version and the list, and get their go-ahead.

## 3. Version commit, pull request, tag

GitHub accepts changes to `main` only through a pull request, so the version commit gets a branch.
The tag stays on this computer until that pull request is merged: pushing it is what releases.

```powershell
git switch -c release/X.Y.Z
```

```powershell
npm version patch -m "Release %s"
```

(or `minor`). npm writes the version into `package.json` and `package-lock.json`, commits them as
"Release X.Y.Z" and makes the tag `vX.Y.Z`. The workflow fails if the tag and `package.json`
disagree, so always tag with `npm version`, never with `git tag` by hand.

Push the branch without the tag (no `--follow-tags`), and open the pull request:

```powershell
git push -u origin release/X.Y.Z
```

```powershell
gh pr create --base main --title "Release X.Y.Z" --body "Version bump for X.Y.Z. Merge with a merge commit."
```

The user merges it, with **Create a merge commit**. Squash and rebase make a new commit, which
leaves the tagged one outside `main`. If that happened, stop and ask before pushing the tag.

After the merge, check that the tagged commit is part of `main` (exit code 0), then push the tag:

```powershell
git fetch origin; git merge-base --is-ancestor vX.Y.Z origin/main; $LASTEXITCODE
```

```powershell
git push origin vX.Y.Z
```

The tag starts the Release run. Go back to `main` with `git switch main` and `git pull`.

## 4. Follow the run

```powershell
gh run list --workflow release.yml --limit 1 --json databaseId,status,conclusion,headBranch,url
```

Check that `headBranch` is the new tag, then wait for that one run in the background (no polling loop):

```powershell
gh run watch <databaseId> --exit-status
```

It usually takes a few minutes. When it is done:

```powershell
gh release view vX.Y.Z
```

Tell the user the version, the Release page link, the image tag (`ghcr.io/xtimpact/dummy-detection:X.Y.Z`),
and that servers pick it up within 15 minutes.

## If the run fails

- **Checks or image job failed:** nothing was published. Find the cause with
  `gh run view <id> --log-failed`, fix it in a new commit, and release the next patch version. Don't
  delete or move a pushed tag. Tags are cheap; a moved tag confuses servers and the notes.
- **Only the GitHub Release job failed** (the image is already out): fix the cause if it is in the
  repository, or re-run that job with `gh run rerun <id> --failed` if it was GitHub's fault.
- **The image is private** (servers can't download it, usually only after the first release):
  the user has to make the package public on GitHub (profile → Packages → dummy-detection →
  Package settings → Change visibility). Tell them; this is a setting only they should change.
