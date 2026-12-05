# CRM Learn Android app

A small Java shell (WebView + background job) around a bundled web UI in `app/src/main/assets/www/`.

- `MainActivity.java`: WebView and the `Native` bridge (asset/cache reads, network fetch, share sheet, copy, backup/restore files).
- `DailyReceiver` / `DailyJob`: around 8 am daily, checks `content/news.json` in the repo and quizzes due, and posts one notification.
- `assets/www/app.js`: all UI (sidebar, card deck, search, detail sheet, deep dives, spaced-repetition quizzes, live RSS feeds, settings).
- `assets/www/content/`: a bundled copy of `/content`, used offline and until the first sync.

## Build
```
export ANDROID_HOME=/path/to/android-sdk          # platforms;android-35, build-tools;35.0.0
export CRM_KEYSTORE=/path/to/crmlearn.jks CRM_KEYSTORE_PASS=...   # same key, or phones must uninstall first
cp -r ../content app/src/main/assets/www/content
gradle assembleRelease
```
Bump `versionCode` in `app/build.gradle` for each release. If the signing key changes, install fails over the old app: back up in Settings, uninstall, install, restore.
