# Uquna (life-hub-JT)

Static web app (no build step) served by GitHub Pages from `main`, plus an Android shell in `android/` that loads that site.

## Publishing
The owner wants finished, tested work merged into `main` and pushed right away (fast-forward from the work branch), without asking first.
After a push that touches `android/`, check that the "Android app" GitHub Actions run succeeds.

## Every change that reaches users
1. Bump the cache number in `sw.js` (`life-hub-vNNN`).
2. Add an entry at the top of `lib/changes.js` with the same number as `v`, today's date, a short title and 1–4 plain-language items.
   Add `app: N` when the change needs Android app version N (`Bridge.version()`).
   Uquna shows the user a notification and a "What's new" card from this list.
3. Changes to `android/` rebuild the APK on push to `main` (`.github/workflows/android.yml`); bump `Bridge.version()` when the JS needs new native methods.
