---
name: release
description: Cut an OwnGains release: runs the pre-flight checks, works out which release.sh flags this release needs, and hands over the exact command to run. Use when asked to release, cut a version, or publish a new APK or Play Store AAB.
disable-model-invocation: true
---

# Cutting an OwnGains release

`scripts/release.sh` is the whole release path: version bump → `npm install` → lint →
a11y → typecheck → jest → prebuild → signed per-ABI APKs, then a signed AAB, via
`local-expo-build` → git push → `gh release create` → Play upload. It takes eight steps and several minutes, and it reverts the version
bump on failure but not the prebuild.

**You do not run it.** It pushes, publishes a GitHub release and uploads to Play, so the
user starts it. Your job is everything up to the command, then the handover.

## Steps

1. **Check the tree is releasable.** A release commits `git add .`, so anything dirty goes into the release.

   ```bash
   git status --short
   git rev-parse --abbrev-ref HEAD
   git fetch -q origin main && git merge-base --is-ancestor origin/main HEAD && echo up-to-date
   git log --oneline -5
   node -p "require('./package.json').version + ' / ' + require('./app.json').expo.version"
   ```

   Report uncommitted files and let the user decide. Do not commit or stash for them. If
   `package.json` and `app.json` versions already disagree, say so: the bump writes both,
   so a mismatch means a previous run was interrupted.

   The script refuses to run off `main` or behind `origin/main`, so report either now. It
   also stops when `SENTRY_AUTH_TOKEN` is unset (in `.env` or the shell) unless given
   `--no-sourcemaps`, so mention that in the handover.

2. **Run the verification the script will run**, so a failure costs seconds instead of
   showing up four minutes into a build:

   ```bash
   npm run lint && npm run lint:a11y && npx tsc --noEmit && npm test -- --silent
   ```

   If any of these fail, stop and report. Do not suggest `--no-test` to get past a real
   test failure. It is meant for a slow local run.

3. **Decide the flags.** Check whether native dependencies changed since the last release
   tag. A new or upgraded `expo-*` / `react-native-*` package, or an edit under
   `plugins/` or `modules/`, means the incremental prebuild is not enough:

   ```bash
   git diff "$(git describe --tags --abbrev=0)"..HEAD -- package.json plugins/ modules/ app.json app.config.js
   ```

   - native deps, `plugins/`, `modules/` or app config changed → no flag (the script
     sees the change and runs a clean prebuild)
   - otherwise → `--no-prebuild` for a faster incremental build without the script's
     30-second prompt
   - `--no-push` only if the user explicitly wants the bump kept local
   - `--no-test` only if the user explicitly asks to skip jest
   - `--no-version-code` only if the user explicitly wants `android.versionCode` left
     alone. By default it goes up by 1 on every run, even when the version is kept. Play
     rejects an AAB that reuses a code, so skipping the bump makes this build unuploadable
     if the previous one already went to Play.
   - `apk` if the user only wants a GitHub release and not a Play Store upload. It
     saves the second gradle pass (`bundleRelease`).
   - `aab` if the user only wants the Play Store bundle, with no GitHub release.
   - `ota` when the change is JS-only and the native fingerprint matches
     `.ota-runtime-version`: it publishes an over-the-air update instead of building, with
     no `versionCode`, Play upload or GitHub release.

4. **Check the changelog has something to release.** The script moves `[Unreleased]` in
   `CHANGELOG.md` under the new version's heading before building (the app shows it
   under Settings -> What's New, and it becomes the GitHub release notes), and it stops
   if `[Unreleased]` is empty:

   ```bash
   node scripts/release-changelog.js check && sed -n '/^## \[Unreleased\]/,/^## \[[0-9]/p' CHANGELOG.md
   ```

   If it's empty, compare against `git log` since the last tag and offer to write the
   missing entries. The script releases with empty notes if the user says there is
   nothing to note. Also flag entries that are vague or written for developers under a
   user-facing heading, since users read them in the app.

5. **Check `gh` is authenticated**, because phase 6 fails at the very end otherwise, after the
   full build:

   ```bash
   gh auth status
   ```

6. **Hand over.** Tell the user the exact command to run in their own terminal and the
   version it will bump to. Pass `--bump` (patch, minor, keep or an exact `1.2.3`) and
   `--message` (`Release v<version>` unless the user wants another), which skip both
   prompts so the run is unattended:

   ```
   bash scripts/release.sh [apk] [--no-prebuild] [--no-version-code] --bump=<version> --message="Release v<version>"
   ```

   Tell them where the output goes, in `release/`: `OwnGains-v<version>-<abi>.apk` per ABI
   (these are what get attached to the GitHub release) and, unless `apk`,
   `OwnGains-v<version>-<versionCode>.aab`. The script uploads the AAB to the `internal`
   Play track (or the `--play=` tracks) when `.env` sets `PLAY_SERVICE_ACCOUNT`, and leaves
   it local for a manual Play Console upload otherwise.

## Notes

- Builds are local only. This project does not use EAS. `--no-sync` in the script is
  there to stop `local-expo-build` pushing a versionCode to it.
- One-time setup the script does not do: `npx local-expo-build keystore import <your.jks>`.
  If the user has never released from this machine, the APK phase fails without it. The
  signing secrets file is not in this checkout, so never invent values for it.
- Under WSL on a `/mnt/c` path the script mirrors the project to `$HOME` and builds there,
  because gradle over 9p is unusably slow. The `.git` directory is not mirrored, so the
  push and release phases run back in the original tree.
- The script prints a reminder about `xlsx` being pinned to a SheetJS CDN tarball, which
  makes it invisible to `npm audit`. If it appears, relay it: it needs a human to check
  <https://cdn.sheetjs.com/> for a newer release.
- The tag is `v<version>-<timestamp>`, so re-releasing the same version never collides.

## What `release.sh --help` leaves out

- Under WSL each sync wipes the mirror except `node_modules`, `android/` and `.expo/` (where the prebuild stamp is kept).
- Its prebuild goes through `scripts/prebuild.js`, the same one `npm run android` uses: clean only when packages or their lockfile resolutions, `app.json`/`app.config.js`, `plugins/`, `modules/` or `assets/` changed since the last clean one (hashed into `.expo/prebuild.stamp`, minus the version bump). Otherwise it asks, and runs an incremental one after 30 seconds.
- Before building it refuses to run off `main`, behind `origin/main`, or with `gh` logged out, and with Play upload on it sets `versionCode` above the highest one Play already has. Every run is logged to `release/release-<timestamp>.log` (last 20 kept), ending with a `FAILED ... during [step]` line when it fails.
- Before building it stamps `CHANGELOG.md` (`scripts/release-changelog.js`): `[Unreleased]` becomes `[x.y.z] - date` with a fresh empty `[Unreleased]` above, and that section becomes the GitHub release notes.
- Whenever an AAB is built and `.env` sets `PLAY_SERVICE_ACCOUNT` (the service-account JSON or a path to it), `scripts/play-upload.js` uploads it with `docs/play-release-notes.txt` as its "What's new" text, and empties that file once the upload succeeds. A failed upload only warns and prints the retry command.
- It sets `KOFI_URL` in `src/shared/distribution.ts` for the APK build only (Settings links to Ko-fi there, and offers the Play Billing tip jar everywhere else) and fails if the AAB bundle contains the link, since Play's Payments policy bans external payment links.
- Before the push it runs `.github/workflows/ci.yml` under `act` (needs act and Docker), so a broken lockfile or Linux-only failure is caught locally.
- `ota` publishes a JS-only fix as an over-the-air update instead of building: version bump and changelog stamp (no `versionCode`), checks, `publish-ota.js --upload=$OTA_UPLOAD` (`.env`: an scp target `user@host:/host/path`, the host folder mounted as the server's `UPDATES_DIR`, so key-based SSH is required, separately for Git Bash and WSL), then commit and push, with no GitHub release or Play upload. Store releases write `.ota-runtime-version` (tracked), and `publish-ota.js` refuses a checkout whose fingerprint differs from it.
- `plugins/withGradleTuning.js` sizes the Gradle/Kotlin heaps and worker count to the machine running prebuild.
