# OwnGains

<a href="https://play.google.com/store/apps/details?id=com.owngains.app"><img alt="Get it on Google Play" src="https://play.google.com/intl/en_us/badges/static/images/badges/en_badge_web_generic.png" height="60" align="middle"></a>
<a href="https://ko-fi.com/superak0s"><img alt="Support me on Ko-fi" src="https://ko-fi.com/img/githubbutton_sm.svg" height="40" align="middle"></a>

**Your entire gym life in one app. It works completely offline, without an account, a server or a signup.**

OwnGains is available on [Google Play](https://play.google.com/store/apps/details?id=com.owngains.app). Signed APKs are also attached to every [GitHub release](https://github.com/Superak0s/OwnGains-App/releases).

OwnGains is a fitness tracking app that puts you in control. Build your split, log your workouts, track your body, manage your supplements, and analyze your progress, all from your phone. Unlike every other fitness app, OwnGains doesn't force you into the cloud: it runs **100% offline** with everything stored privately on your device, and the cloud is a strictly optional extra.

---

## 📴 Offline is the default, not a fallback

**You can use every core part of OwnGains without ever creating an account, connecting to the internet, or trusting anyone else's server.**

Open the app, pick Offline mode in onboarding, and you're in, without an email, password or login screen. A local profile is created for you on the spot. From then on, **everything is stored on your device**: your program, every logged set, body weight, progress photos, macros, measurements, supplements, streaks, and all your analytics. Nothing is uploaded. The only network requests are exercise pictures from a GitHub repository if you set one, any crash reports you opt into, a bug-fix update check against the official server when the app opens, and a daily check for a newer version in the APKs from GitHub releases. There is no account to delete, because there was never an account.

- **No server required, ever.** The full workout tracker, planner, split builder, body tracking, supplements, analytics, themes, and widgets all work with zero infrastructure.
- **Works in a dead-zone gym.** Concrete basement with no signal is the normal case, not an edge case. The app never waits on a network call to let you log a set.
- **Your data is yours, on your hardware.** In offline mode none of your data leaves the phone, and a full backup (including progress photos) exports to one passphrase-encrypted file you can keep, move to a new phone, and restore.
- **Offline-first even when you're online.** In server mode, sets logged without connectivity are queued locally and replayed automatically when you reconnect. Local session IDs are remapped to server IDs, and anything that fails remains in the queue instead of disappearing.
- **Optional server, on your terms.** Server mode only adds cross-device sync and the social/live features. You can use the official server at `owngains.superak0s.com`, run by the developer in Greece, or your own self-hosted [OwnGains Server](https://github.com/Superak0s/OwnGains-Server), and the login screen can find a self-hosted server on your LAN over mDNS so you never type an IP. On the official server you can also sign in with Google. An existing account is linked after you enter its password, and Settings can unlink it again. The button is never shown for any other server, so no self-hosted server receives a Google token.
- **A server can keep features on-device.** It can declare features it would rather not store (tracking and supplements, today). The official server does exactly that, so body tracking, progress photos, cycle data and supplements never leave your phone even in server mode. The app picks that list up and keeps those features local-only while everything else still syncs. Settings shows which ones under "Kept On This Device".
- **Switch anytime.** Offline vs. server mode is chosen at onboarding, and Settings or the login screen can take you back there. The change applies immediately, with no restart.

---

## What you can do

### 🧱 Build your split properly

Split creation is a core feature. You can start from a template, from a spreadsheet, or from nothing at all.

- **Build a split from scratch, day by day.** "Create New Split" opens a full builder: name the split, add as many days as you want, name each day (with suggestions from the muscles that day trains most, your existing day names and the built-in templates), and fill each day with exercises and set counts. Days collapse and expand as you work, so a 6-day split is still readable.
- **Pick exercises from the bundled database.** Each day's exercise picker searches 873 canonical exercises with a **tri-state muscle filter** (tap a muscle once to require it, again to exclude it) and shows the primary muscles and equipment for every result. Muscle groups are filled in from the database, so you don't hand-type them.
- **Start from a built-in template.** Push Pull Legs, Full Body, and Upper/Lower come with the app, pre-populated with days and exercises. Load one as-is or open it in the builder and make it yours.
- **Insert or replace.** With a program already loaded, a new split can either **start a new program** or be **inserted into your current one**, so you can bolt an extra block onto what you're already running.
- **Edit an existing split at any time.** Reopen any split in the same builder to rename days, add or remove exercises, and adjust set counts. Changes are written straight back into your program.
- **Import a split from a spreadsheet.** Upload `.ods` / `.xlsx` / `.xls` and the parser reads your days, exercises, muscle groups, and set counts. Exercise names are fuzzy-matched against the bundled database (abbreviations like `db`, `rdl`, `ohp` included). Confident matches are accepted automatically and the rest go to a review modal where you pick the right one. Sample spreadsheets to try it with are in [`example-programs/`](example-programs/).
- **Multi-person split columns.** A spreadsheet with a column per training partner becomes selectable splits in the app. Pick which one you're training as, and everyone's set counts are kept separate in the same program.
- **Weekly volume as you build.** A per-muscle weekly set count (a primary muscle counts 1, a secondary one 0.5) for the split you have selected.
- **Export your program** for backup or to hand to someone else.

### 🏋️ Track your workouts

- **Log sets as you lift**: weight, reps, notes, and warm-up flags, set by set. Quick-added and deleted sets can be undone, and each exercise remembers its own kg or lb unit.
- **Workout notes**: a note for the whole workout, written above Finish workout and editable later from the workout's details in your history.
- **Log a past workout**: forgot to log, or would rather log later? "Log a past workout" on Home lets you pick the day you trained, then opens a normal workout session that records your sets but no durations, rest or session time.
- **Drop sets**: add drops to a set, each with its own lower weight and reps. The set still counts once, and its drops count toward volume and total reps.
- **Reps in reserve**: rate each set's effort as reps left in the tank (sets logged with the old RPE scale are converted automatically).
- **Auto-progression prompt**: the next set's weight is suggested from your last set's reps and reps in reserve (toggleable).
- **Your own exercise pictures**: point the app at a public GitHub repository with your pictures, or pick a zip file, and they show next to your exercises. Tap one to swipe through every picture of that exercise. Off until you set it, and nothing is downloaded before that. A repository is downloaded once and its pictures are kept on your phone, so they show without a connection too. Press Load pictures again after you change them. Name each picture after its exercise (`Barbell Curl.jpg`), or put it in a folder with that name. Numbers such as `Barbell Curl_0.jpg` set the order.
- **Rest timer & smart time estimates**: see how long you've rested and get an estimated time remaining and finish time for the session based on your pace. A rest reminder tells you when your rest reaches the time you set, as a notification or as a full-screen alarm like the supplement alarm.
- **PR celebration & live session stats**: personal records are called out as you hit them, and a running ticker tracks the session.
- **Machines**: list the machines you use for an exercise, each with a pin setting, note and weight step for the ▲/▼ arrows next to the weight (5 kg by default, set in kg or lbs whatever unit you log in), and switch between them mid-workout. Names from your other exercises and logged sets, and those friends at your gym shared with you, are offered as one-tap suggestions, and best stats can pool every machine or keep each one separate.
- **Add exercises or extra sets on the fly** mid-workout, with the same fuzzy matching so nothing gets duplicated, a muscle browser, and muscles filled in for known exercises.
- **Swap an exercise**: editing one suggests others that work the same primary muscle, the ones you log most first.
- **Empty workouts**: start a workout outside your plan, even with no plan at all, and add exercises as you go. It is saved to your history only.
- **Day locking & weekly reset**: completed days lock until your week resets, keeping you on schedule (start a finished day again from its banner, or unlock days in Settings).

### 📊 See your progress

- **Per-exercise analytics** with charts for weight and rep trends over time.
- **Full screen charts**: tap any chart for time ranges, Y axis and label settings, landscape, pinch zoom, point details, trend and goal lines, record markers, a goal button under each line chart that projects when you reach the goal, with a projection view from today to that date, period comparison, and image or CSV export. Settings are saved per chart.
- **Estimated 1RM**: current estimate, all-time best, and trend across sessions.
- **Personal records**: heaviest set, most reps, best estimated 1RM, each with the date you hit it, plus your best weight at every rep count from 1 to 12.
- **Progress rate**: how fast your estimated 1RM is moving in kg/week, with a stall warning.
- **Rep range split**: share of working sets trained in the strength, hypertrophy, and endurance ranges.
- **Training frequency**: sessions per week, typical gap between sessions, days since the last one.
- **Rest & fatigue**: average rest between sets and how far reps fall off from the first set to the last.
- **Weekly sets**: working sets this week and your 4-week average. For a muscle group they are compared with the 10 to 20 sets a week most muscles need to grow.
- **Muscle group view**: every exercise in a muscle group with its own estimated 1RM and 30-day trend, plus weekly sets, frequency and rep ranges for the group.
- **Training summary**: volume and set counts by muscle group over the last 90 days, the last 30 days, this week or a custom range, with undertrained muscle groups called out.
- Overlay your body weight against your lifting numbers to see the full picture.

### 📈 Track your body

Every tracking sub-tab is its own widget board: the calendar, the "today" card, the history list, and the charts are all widgets you can add, remove and reorder. Charts can also be made larger, and the "today" card half-width.

- **Weight**: daily weigh-ins in your preferred unit (kg/lb), with history and a trend chart.
- **Progress photos**: capture and store photos privately, with gallery view, zoomable full-screen view, side-by-side comparison, and muscle-group tagging. Photos are compressed on capture.
- **Macros**: log protein, carbs, fat, and calories against your goals, with a ± margin of error per entry.
- **Body fat**: track body-fat measurements over time (height-aware).
- **Body measurements**: log waist, arms, chest, and define your own custom measurement types.
- **Hydration**: daily water intake against a goal, with a ± margin per drink, a weekly goal view and history. Android Quick Settings tiles log water without opening the app.
- **Recovery**: log muscle soreness by tapping a 3D body you can turn and zoom (or a list), with a calendar, history, a morning recovery check (also on Home when a sore muscle is due), a per-muscle dashboard with personal notes, recovery analytics, and injury logging/history.
- **Cycle**: log cycles, per-day flow intensity, and symptoms, with cycle status, predicted period windows, and calendar decorations.
- **Health** _(Android)_: steps, heart rate and sleep from Health Connect, with trend charts. Weight, body fat, hydration and nutrition can be imported from it too. A daily copy is kept on the phone, so days older than Health Connect's 30-day limit remain.
- Every metric has a trend chart and a history list.
- A universal calendar lets you jump to any date for any metric.

### 💊 Never miss a supplement

- Track your supplements and doses with fast quick-logging, per-supplement color/icon, and a daily streak.
- **Multiple doses a day**: set how many doses a supplement takes and the gap between them. The day's count fills in as you log each one.
- **Daily reminders**: local notifications at the times you set. They repeat on their own and keep working after a reboot, and they work offline like everything else. Pick the time on hour and minute scroll wheels, and choose Notification or Alarm. An alarm works like a clock app alarm: it shows the alarm icon in the status bar, wakes the screen and keeps ringing on the alarm volume (even with the ringer silent, and through Do Not Disturb) until you tap Snooze or Dismiss, or for 10 minutes. It opens full screen instead of showing a notification, on a locked phone or over another app (choosing Alarm asks for notifications, "Alarms & reminders", "Full screen notifications" (Android 14 and later) and "Display over other apps" in turn, each with a shortcut to its settings page).
- **Next-dose reminders**: logging a dose of a multi-dose supplement schedules a reminder for the next one, on time (Android asks you once to allow exact alarms, and on Xiaomi, Samsung, Huawei, Honor, OnePlus, OPPO, realme and vivo phones the app also points you once at the battery settings that would delay it).

### 📅 Schedule workouts

- The **Schedule** widget on Home (also on Plan in trainer mode) books workouts on future days at a 24-hour time picked on the same scroll wheels, optionally tied to a program day, with a reminder (notification or alarm) before each one.
- Turn on **Add to my calendar** to copy them into the phone's calendar with `expo-calendar`.
- A trainer suggests workouts from a client's Plan tab or client page, which lists only what that trainer suggested to them, and the client accepts or declines them. A Schedule tab on the trainer in Friends lists their suggestions.

### 👥 Train with friends _(server mode)_

- Add friends from the **Find Friends** search bar or by scanning their **QR friend code**.
- **Granular sharing**: switch each permission on or off per friend, grouped into Progress, Live workouts, Coaching and Same gym (Share My Machine Names).
- **Use a friend's plan**: any program shared with you can be made your own with one tap.
- **Messages**: chat with friends, and between a trainer and their clients, with unread badges, read receipts, deleting your own messages (and editing them for 15 minutes) and a notification when a message arrives, even with the app closed (needs a build with `google-services.json`, otherwise only while the app is running). It needs a server with a working FCM key: a server without one, or with `DISABLED_FEATURES=messages`, switches messaging off and the app hides it until that changes.
- **Joint sessions**: work out together in real time, synced set-for-set.
- **Watch sessions**: spectate a friend's live workout as it happens.
- **Trainer mode**: switch the app into a coaching tool from Settings or a Home widget. A Clients tab shows who needs attention and who is on track, a calendar of each client's sessions (with you or on their own), lets you send someone a trainer request (by username or by scanning their friend QR code) or cancel one you sent, and lets you stop coaching a client. Start session runs one of the client's splits, one of your own program days, or an empty workout, one client at a time. A session ends when you stop it or after 30 minutes with no set logged from either phone. Send program shares the splits you pick. Tapping the Programs title switches between your programs and a client's, and Edit program (or a running session) opens it on the client's program, edited with the same tools as your own. A trainer save that removes days asks the trainer to confirm, and the client's Plan tab then offers to undo the trainer's change for 7 days. A client who accepts, or grants a friend the trainer scope by hand, lets that trainer drive their workout live from their own phone and send them a plan. The grant is workout read/write only: a trainer request can never touch your account or delete anything. Each client's page lists which permissions they have given you. A Progress tab shows a client's analytics, and tapping its title switches client with the same username search as Track. Tracking Access is never granted along with Trainer Access: the client turns it on in Friends, or accepts the Ask for Tracking Access request you send from their page. Their phone then sends their tracking data and progress photos to the trainer's phone, which shows them, view only, in the normal Tracking screen. Tapping the Track title switches between your own tracking and a client's, picked with a username search. The data is end to end encrypted, so the server relays it without being able to read it. Both phones show a safety code to compare. A trainer keeps their own Supplements tab, and a client sees "Logged by @trainer" on every workout their trainer logged for them.
- **Blocking and reporting**: block or report an account from its profile, search results or by long pressing its conversation in Messages, and manage blocked users from Settings. A blocked account can no longer message you.

### 🧩 Widget boards everywhere

Every screen has a customizable widget board. Add, remove, resize, and reorder widgets with a two-finger downward pull or the "Edit Widgets" panel, tap Done to leave edit mode, and restore the default layout from the widget gallery. In edit mode, Customize gives a placed widget its own name, emoji icon and subtitle (leave a field empty for the default). Each screen has an independent, per-user layout, seventeen boards in total:

- **Home:** next workout, weekly progress, workout history calendar, streak, morning recovery check, a towel tracker (photo, uses per finished workout, your own wash limit, kept on the device only), **plus any widget from any other board**, so the home screen can borrow your weight trend, weekly volume, or friends list.
- **Progress:** exercise/muscle selector, workout history, weekly sets, exercises in a muscle group, estimated 1RM, personal records, progress rate, rep range split, training frequency, rest & fatigue, plus weight progress, reps progress, all set data and last workout from the gallery
- **Workout:** day, total sets, progress, session stats
- **Plan:** build your plan, your splits, schedule, weekly volume, program
- **Friends:** find friends and your friends on one tab, pending and sent requests on the other
- **Clients (trainer mode):** needs attention, on track, requests sent
- **Client page (trainer mode):** this week's progress against the target, schedule, recent sessions, permissions, tracking
- **Tracking:** each sub-tab (Hydration, Weight, Photos, Macros, Body Fat, Measurements, Recovery, Cycle, and Health on Android) has its own board

### 🎨 Make it yours

- 7 built-in themes (Light, Dark, Yellow, Red, Green, Blue, Pink), plus automatic light/dark switching.
- **Create your own custom themes** with a full color editor.
- **Font and text size**: Serif, Mono, Condensed or Casual (Android's built-in fonts), and text from 90% to 130% on top of the phone's font size.
- **Skins**: share your theme, font and widget layouts, or load one from the skin marketplace by ID, link or file. Choose colors, font, layouts or any mix and preview them across the app before applying. Publishing and rating need an account on the official server. The marketplace is an optional service on OwnGains-Server, and the official one is the default even for self-hosted servers.
- **Interactive tutorial**: a short tour that opens by pointing trainers to Trainer Mode, then covers only the easy-to-miss parts of each screen with spotlights and practice mini-demos, plus friends, sharing, joint-session and trainer chapters in server mode. Reopen it any time from Settings.

### 🔧 Settings

A short menu with your profile at the top and one page each for Account, Workout, Appearance, Storage and Sync, Privacy and Data, and About. Actions that can't be undone sit in a Danger zone at the bottom of their page.

- Account editing (name, email and a profile photo, which online mode keeps in sync across your devices and shows to your friends) and password change
- **Screen order** (move any screen earlier or later in the list)
- Sync queue status with a manual "Sync Now"
- Rest-time, manual-time, auto-progression and PR-celebration preferences
- Your own exercise pictures, from a GitHub repository or a zip file
- Analytics comparison target, theme editor and lifetime stats
- Connected server, its version, and which features it keeps on-device
- Workout history editing (per set, or per exercise across the whole split, with muscles filled in from the exercise database), and importing history from a Strength Level CSV export
- **Health Connect** _(Android)_: sync now, and Keep Health Data to keep or delete the daily copy of steps, heart rate and sleep
- An admin/test mode for recording data without touching your real stats

**Give Feedback** sends a bug report or idea straight to the developer from inside the app, in any mode and whatever server you use, with an optional email for a reply.

**About → What's New** shows the release notes for the installed version, with every earlier version a tap away and a filter for added, changed, fixed or removed.

Under **Privacy and Data**: the privacy policy, **Export My Data**, **Export for AI** (the categories you pick as one text file or a zip, with instructions for the model that reads it), **full device backup and restore of everything including progress photos, encrypted with a passphrase you choose**, opt-in crash reports, opt-in usage metrics, blocked users, and **Delete Account**.

## Privacy

- Offline mode sends none of your data anywhere. There is no account and no telemetry by default. The only requests are exercise pictures from GitHub if you set a repository, any crash reports you opt into, the bug-fix update check, and the GitHub APK's daily update check.
- Health Connect data is only read, never written, and the steps, heart rate and sleep summaries are kept on your device only.
- The official server (`owngains.superak0s.com`) is run by the developer on their own hardware in Greece. It stores accounts, workouts, programs and friends, but not tracking or supplement data, which stay on the device.
- Crash reporting and usage metrics are both opt-in, chosen on first sign-in, changeable in Settings at any time. Crash reports, screen-load traces and diagnostic logs go to the developer's self-hosted [GlitchTip](https://glitchtip.com) instance (`glitchtip.superak0s.com`), not to Sentry's cloud. Usage counts (screens, features, workouts, daily opens) go to Google Analytics for Firebase, with the advertising ID and ad personalization off, and app start and slow-operation timings go to Firebase Performance Monitoring.
- Backups are encrypted with a passphrase you choose, so an exported file is useless to anyone else. The Export for AI file is not encrypted, because an assistant has to read it.
- Delete Account wipes everything: the local profile and database offline, and your account with every row attached to it on the server you are signed in to. Only moderation reports are kept after the account is deleted, unlinked from it.
- Android permissions are limited to notifications, vibrate, boot-completed (to restore reminders), exact alarms (so a next-dose reminder isn't delayed), display over other apps and full screen notifications (so a supplement or rest alarm opens full screen), internet, Wi-Fi state/multicast (for LAN server discovery), wake lock (for the Quick Settings water tiles), and read-only Health Connect access to weight, body fat, hydration, nutrition, steps, heart rate and sleep. Unused permissions are actively pruned out of the manifest at build time.

The web copies of the legal text are generated from the in-app screens: [privacy policy](docs/privacy-policy.html), [terms of service](docs/terms-of-service.html), [account deletion](docs/delete-account.html). Run `npm run build:privacy-policy` after editing either screen.

---

## Technical overview

### Stack

- **React Native 0.88.1** + **React 19.3.0** on **Expo ~58** (New Architecture, Hermes), written in **TypeScript ~6.0**.
- **Navigation:** React Navigation v7 (native-stack + a docked bottom bar that shows the current screen's name and the workout, `ScreenBar`).
- **State:** React Context (no Redux): `AuthContext`, `WorkoutContext`, `ThemeContext`, `JointSessionContext`, plus custom hooks under `src/shared/context/hooks`.
- **Local storage:** **`expo-sqlite`** (WAL mode) behind `src/shared/services/sqliteStorage.tsx`, a key/value + record store. Plus `expo-file-system` for photos and `expo-secure-store` for auth tokens.
- **Charts:** `react-native-gifted-charts` + `react-native-svg`, with `expo-screen-orientation` for the landscape chart view and `react-native-view-shot` for chart image export.
- **3D body:** `expo-gl` with plain WebGL (`src/shared/components/bodyMap/`). Taps are matched to muscles in JS (`pickMuscle`).
- **UI/animation:** `react-native-reanimated`, `react-native-worklets`, `react-native-gesture-handler`, `expo-linear-gradient`, `react-native-pager-view`, `react-native-safe-area-context`, `react-native-screens`.
- **Media/files:** `expo-camera` (also scans friend QR codes), `expo-image`, `expo-image-picker`, `expo-image-manipulator`, `expo-document-picker`, `expo-sharing`, `xlsx`, `react-native-qrcode-svg`.
- **Health:** `react-native-health-connect` (Android Health Connect, read only).
- **Payments:** `expo-iap` (Google Play Billing tip jar).
- **Crypto:** `expo-crypto` for AES-GCM backup encryption over a PBKDF2-derived key.
- **Notifications:** `expo-notifications` (local, repeating daily triggers), `expo-calendar` (scheduled workouts in the device calendar).
- **Networking/discovery:** `react-native-zeroconf` (mDNS LAN server discovery) and a WebSocket for real-time features.
- **Crash reporting:** `@sentry/react-native` reporting to a self-hosted [GlitchTip](https://glitchtip.com) (Sentry-compatible), DSN from `EXPO_PUBLIC_SENTRY_DSN`. GlitchTip receives errors, performance traces and structured logs. It has no session tracking (so no crash-free or active-user rates) and doesn't document support for the SDK's metrics API. To confirm what actually arrives, use Settings → diagnostics → send test event.
- **Usage analytics:** `@react-native-firebase/analytics`, configured from `google-services.json` (gitignored and optional: builds without it send no usage metrics). `firebase.json` keeps collection off until the telemetry switch is on, and `metric.*`, `trackFeature` and `trackScreenView` in `crashReporting.tsx` log Firebase events. `trackSpan` and `startTrace` record Firebase Performance custom traces (API requests by templated route, sync runs, LAN scans, backups, restores, imports). The perf Expo plugin is deliberately not applied, so OkHttp is not instrumented and no request URLs are collected.
- **Device/system:** `expo-dev-client`, `expo-constants`, `expo-navigation-bar`, `expo-status-bar`, `expo-splash-screen`, `expo-system-ui`, `@react-native-community/datetimepicker`.

### Architecture

- Feature-based layout under `src/features/<feature>/`: screen(s) plus, where needed, `components/`, `hooks/`, `utils/`, `widgets.ts`, and a `services/` folder split into **`on/`** (server) and **`off/`** (offline) versions. `friends` is the exception: it is server-mediated by nature and has no `off/` twin. `analytics`, `homescreen`, `healthConnect` and `tutorial` have no `services/` folder. `settings/services/feedback.ts` always posts to the official server, so it has no `on/`/`off/` split either.
- **App mode dispatch** (`src/shared/services/appMode.tsx` + `dispatchProxy.tsx`): every service call is routed to the `on/` or `off/` version at call time based on the current mode (persisted under `appMode`). A contract test fails if an `on/` module exports something its `off/` twin doesn't, so the two modes can't silently diverge.
- **Per-feature local-only override** (`src/shared/services/localOnlyFeatures.ts`): a server publishes on `/healthz` the features it does not store, and those dispatch to `off/` even in online mode. The list is cached against the server URL it came from, so a cold start with no network doesn't post to routes that would 404.
- **Split building** (`src/features/plan/utils/`): `splitTemplates.tsx` turns the built-in templates (`defaultSplits.json`) into a program, `splitDraft.ts` converts a program back into editable day drafts and writes edits into the right split column, and `matchProgram.ts` + `src/utils/exerciseDb.ts` do the fuzzy matching against the bundled 873-exercise database.
- **Offline sync queue** (`src/shared/context/hooks/useSyncManager.tsx`): sessions started offline get `local_` IDs. On reconnect, queued `startSession` / `recordSet` / `endSession` operations are replayed and local IDs are remapped to server IDs. Failed ops stay queued and are visible in Settings.
- **Auth** (server mode): JWT refreshed a minute before it expires, plus one deduplicated refresh-and-retry on any 401. Only an explicit credential rejection logs you out. A server error or dropped connection keeps the session. Tokens in `expo-secure-store`. Default server `https://owngains.superak0s.com`, overridable in Settings (`@server_url`). A minimum-server-version check (`serverVersion.ts`) warns when a self-hosted server is too old for the app build.
- **Real-time:** one persistent WebSocket (JWT-authenticated, exponential backoff) powers joint, watch, and trainer sessions in server mode.
- **Trainer mode:** every trainee-targeted request goes through `traineeFetch(traineeId)`, which refuses `/api/auth/*` routes and any `DELETE` client-side, so the grant covers workout read/write and nothing else.
- **Reminders:** local scheduled notifications using `expo-notifications`' repeating `DAILY` trigger (`src/shared/services/supplementReminders.tsx`). Alarm-type reminders on Android, and rest reminders set to Alarm (`useRestReminder`), go through the `exact-alarms` module instead (`src/shared/services/supplementAlarms.tsx`): an `AlarmManager.setAlarmClock` alarm that opens the full-screen `AlarmActivity`, which plays the alarm sound until Snooze or Dismiss.
- **Widget system** (`src/shared/context/hooks/useWidgets.tsx`): a shared placement/drag engine. Each screen defines its own registry, defaults, and storage key. A two-finger pull opens the gallery (a dev-only button does the same on emulators, which can't produce the gesture).
- **Storage migrations** (`src/shared/services/storageMigrations.ts`): versioned, append-only rewrites of persisted data, run once each against SQLite's `user_version`, each in its own transaction.
- **Backup** (`src/utils/deviceBackup.ts` + `src/utils/exportEncryption.ts`): exports the whole SQLite store plus base64 progress photos to one passphrase-encrypted file, and re-points photo URIs on restore so images still load after a reinstall.
- **Export for AI** (`src/features/settings/utils/aiExport.ts`): a fixed list of data per category, taken from that same export and the full workout history. A new kind of tracked data is left out until it is added to that list.
- **Expo config plugins** (applied during prebuild): `withGradleTuning` (JVM tuning), `withDebugAppIdSuffix` (debug build installs side by side with the release build), `withAndroidNetworkSecurity` (cleartext to a self-hosted LAN server), `withAbiSplits` (one release APK per CPU architecture instead of one universal APK. The AAB is unaffected), `withHealthConnectRationale` (Health Connect's permission screen opens the privacy policy, as Play review requires), `withCMakeVersion` (native modules build with CMake 3.31.6, whose ninja handles Windows paths over 248 characters), `withNativeDebugSymbols` (the AAB includes native symbol tables, so Play Console shows readable native crashes and ANRs).
- **Local native modules** (`modules/`): `exact-alarms` checks Android's exact-alarm and display-over-other-apps permissions and opens their settings pages, and schedules, re-arms and rings supplement alarms, showing them in `AlarmActivity` over the lock screen. `autofill` asks Android to offer saving the login after sign-in. `hydration-tiles` provides the Quick Settings water tiles. `picture-zip` unpacks the pictures of a zip file.
- **Update check** (`src/shared/services/githubUpdate.ts`): GitHub release builds check the latest GitHub release once a day and offer the download.
- **Forced update** (`src/shared/services/playUpdate.ts`): Play builds run Play's in-app immediate update flow only when the app version is below `minAppVersion` from `/healthz` (server env `MIN_APP_VERSION`), checked at launch and each time the app returns to the foreground. Offline mode is never forced.
- **Over-the-air updates** (`src/shared/services/otaUpdate.ts`): `expo-updates` asks `owngains.superak0s.com/api/updates/manifest` for a newer JS bundle at launch and on foreground, downloads it, and reloads into it when the app next returns from the background (unless a workout is in progress) or on the next cold start. Updates are code-signed (`certs/certificate.pem`, private key in `secrets/expo-updates/`) and keyed by the native fingerprint, so a build only receives bundles its native code can run. Play builds use the `play` channel and GitHub APKs switch to `github`, because only the GitHub bundle may contain the Ko-fi link. Native changes still need a store release, which `MIN_APP_VERSION` can force.

### Time and timezones

- **Days are the phone's local day.** "Today", streaks, weekly totals, calendar cells and cycle phases use local midnight. `toDateString`, `startOfToday` and `daysSinceLocal` in `src/utils/format.tsx` and `weekStart` in `src/utils/dayCompletion.tsx` do the work. `daysSinceLocal` rounds, so a daylight saving day that is 23 or 25 hours long still counts as one day.
- **Server datetimes become instants on arrival.** The server sends MySQL DATETIMEs as zone-less UTC, such as `"2026-09-08 22:45:33"`. `normalizeServerDates` in `src/utils/format.tsx` converts them to UTC ISO strings in `apiClient.ts` and in the WebSocket handler. Read a stamp with `parseDate`, not `new Date(value)`. A zone-less string reads as local time, and a date-only `YYYY-MM-DD` reads as UTC midnight.
- **Stored stamps are UTC.** A back-dated entry is built from the day and time the user picked in local time, then saved as a UTC instant (`backdatedToIso`, used by `buildLocalISOForDate`).
- **Offline sort keys are UTC.** Records and queued syncs sort by their key as text, so every key needs one format. `sqliteStorage.tsx` normalizes keys on every write with `sortableStamp`, and migration 10 rewrote the keys stored before that.
- **The server is told the device's zone.** Day-based requests send `X-Time-Zone` (`timeZoneHeader()` in `apiClient.ts`): supplement lists and streaks, soreness logs and stats, and menstrual stats. The trainer roster also sends `weekStartAt`, the trainer's local Monday as an instant. A server that doesn't read these counts days in UTC.
- **Supplement alarms follow the clock.** Alarm times are set on the device. On `TIMEZONE_CHANGED`, `AlarmReceiver.kt` re-arms the daily alarms, so they ring at the same clock time in the new zone.
- **Tests run in Europe/Athens.** `jest.globalSetup.js` sets `TZ` unless it's already set. To test another zone from PowerShell, run `$env:TZ="America/Los_Angeles"` before `npx jest`. Git Bash doesn't pass `TZ` to Node, and setting `TZ` inside a test has no effect.

### Main screens

Home · Workout · Plan · Progress (Analytics) · Track (Hydration / Weight / Photos / Macros / Body Fat / Measurements / Recovery / Cycle / Health on Android) · Supps · Friends · Settings.

### Path aliases

`@features`, `@shared`, `@utils`, declared once in `tsconfig.json` `paths` (Metro reads them natively) and mirrored in the Jest `moduleNameMapper`.

---

## Development

Requires Node 22 and Python 3 (used by `lint:a11y` and the audit scripts). Native Android builds also need CMake 3.31.6 in the Android SDK (`sdkmanager --install "cmake/3.31.6"`). Copy `.env.example` to `.env` to set `EXPO_PUBLIC_SENTRY_DSN` (crash reports. Dev builds send nothing unless `EXPO_PUBLIC_SENTRY_FORCE_ENABLE=true`) and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (the Web OAuth client ID that the official server also sets as `GOOGLE_WEB_CLIENT_ID`. Without it the Google button stays hidden).

```bash
npm install --legacy-peer-deps   # required: peer deps are not resolvable otherwise
npm start                        # Expo dev server (needs secrets/expo-updates/private-key.pem to sign dev manifests)
npm run android                  # prebuild (clean only when native inputs changed) + run on Android (dev client, not Expo Go)
npm test                         # jest / jest-expo (always writes coverage/)
npm run typecheck                # tsc --noEmit
npm run lint                     # eslint
npm run lint:a11y                # fails on icon-only controls with no accessibilityLabel
npm run build:privacy-policy     # regenerate the docs/ legal pages from the in-app screens
npm run build:third-party-notices # regenerate docs/third-party-notices.md after dependency changes
npm run check:all                # app + sibling server + live smoke test + API audit in one run
python scripts/api_audit.py      # cross-check the app's API calls against the server's routes
```

`check:all` expects the server checkout at `../OwnGains-Server` (override with `OWNGAINS_SERVER_DIR`) and takes `--quick`, `--no-db`, `--app-only`, `--server-only` and `--strict`. CI (`.github/workflows/ci.yml`) runs lint, the icon-label check, typecheck and tests on every push to `main` and on pull requests.

`android/` is a generated directory (`npx expo prebuild --platform android --clean`) and is gitignored. iOS is configured in `app.json` but not maintained, and there is no `ios/` target.

### Feature workflow

Each new feature gets its own branch and is merged into `main` as one commit after review:

```bash
git checkout main && git pull            # start from a clean, up-to-date main
git checkout -b feat/<short-name>        # build and commit here, never on main
# ...review with: git diff main...feat/<short-name>
git checkout main
git merge --squash feat/<short-name>     # once approved
npm run typecheck && npm run lint && npm test
git commit -m "feat(<area>): <summary>"
git branch -D feat/<short-name>          # -D: a squashed branch looks unmerged to git
```

Nothing is pushed until you choose to. If two branches both add to `CHANGELOG.md` under **Unreleased**, keep both sets of lines when resolving the conflict.

## Building a release

Builds are **local only**. This project does not use EAS.

```bash
npm run build:android:apk         # signed per-ABI APKs via local-expo-build
npm run build:android:apk:clean   # with a clean prebuild
npm run build:android:apk:debug   # debug APK, no prebuild
npm run build:android:aab         # AAB
```

`scripts/release.sh` is the full release path: version bump → lint/typecheck/test → prebuild → signed APKs + AAB → git push → `gh release create`. One script for Windows (Git Bash), WSL, and native Linux. It prompts for the version and commit message, stamps `CHANGELOG.md` (the `Unreleased` section becomes the release notes, so it must not be empty), and takes the words `apk`/`aab` (build only that artifact), `debug` and `wsl`, plus `--bump=X`, `--message=MSG`, `--no-prebuild`, `--no-push`, `--no-release`, `--draft`, `--prerelease`, `--no-test`, `--no-version-code`, `--32bit`, `--no-sourcemaps`, `--play=TRACK` and `--no-play` (`-h` lists them all). When `.env` sets `PLAY_SERVICE_ACCOUNT`, the AAB is uploaded to Google Play (the `internal` track by default) with `docs/play-release-notes.txt` as its "What's new" text.

Signing uses `keystore.properties` plus a secrets file (`~/.owngains-secrets`, or `%USERPROFILE%\.owngains-secrets.bat` on Windows), all gitignored. Without them Gradle silently falls back to the debug key and the APK can't update an installed release. [`docs/release-checklist.md`](docs/release-checklist.md) covers the manual smoke test and Play Console checks.

A JS-only fix doesn't need a store build: `scripts/release.sh ota --bump=patch` bumps the version and stamps the changelog (`versionCode` stays), runs the same checks, then `scripts/publish-ota.js` exports the bundle for both channels, uploads its sourcemaps, signs the manifests and copies them to `OTA_UPLOAD` from `.env` (`user@host:/path/to/UPDATES_DIR`) before the commit and push. It creates no GitHub release, so the GitHub APK's update check keeps pointing at the last APK. Every store release records its native fingerprint in `.ota-runtime-version`, and an OTA whose fingerprint differs is refused, because a change to native code, a plugin, the native parts of `app.json` or the `package.json` scripts means installed builds would ignore it. Delete the newest update folder on the server to roll back.

Release APKs are split per CPU architecture. Most phones want the `arm64-v8a` one. `armeabi-v7a` is for older 32-bit devices.

## Changelog

User-facing changes are recorded in [CHANGELOG.md](CHANGELOG.md), newest first. If you're contributing, add a line under **Unreleased** in the same PR as your change.

The file is bundled into the app and shown under Settings → About → What's New, so write entries for the people using the app. Everything except the `Internal` section is visible there, and `Unreleased` appears only in debug builds.

## Support

OwnGains and the official server are built and run by one developer. If the app is useful to you, you can support development on [Ko-fi](https://ko-fi.com/superak0s), or with a one-time tip from the Support Development button at the top of Settings in the Google Play version. The GitHub release APKs link to Ko-fi from the same button.

## App identity

- Name: **OwnGains** · slug `owngains` · package `com.owngains.app` (debug installs alongside as `com.owngains.app.debug`)
- Android permissions: `POST_NOTIFICATIONS`, `VIBRATE`, `RECEIVE_BOOT_COMPLETED`, `SCHEDULE_EXACT_ALARM`, `SYSTEM_ALERT_WINDOW` and `USE_FULL_SCREEN_INTENT` (supplement alarm screen), `INTERNET`, `ACCESS_WIFI_STATE`, `CHANGE_WIFI_MULTICAST_STATE`, `WAKE_LOCK` (from the `hydration-tiles` module), and Health Connect `READ_WEIGHT`, `READ_BODY_FAT`, `READ_HYDRATION`, `READ_NUTRITION`, `READ_STEPS`, `READ_HEART_RATE`, `READ_SLEEP`.

## License

The code is released under the [MIT License](LICENSE). The OwnGains name and app icon are not covered by it: a fork or redistributed build must use its own name and icon. The 3D body is adapted from [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html), © The Database Center for Life Science licensed under CC Attribution 4.0 International.

---

_The server is optional. OwnGains is designed to be fully useful with zero infrastructure. Server mode only adds cross-device sync and the social/live features._
