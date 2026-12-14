---
name: github-release-sync
description: >-
  Rebuilds the Android APK, Windows Setup EXE, and Windows Portable EXE sequentially,
  pushes commits and tag v1.0.0 to GitHub, and updates all three binary attachments on
  the GitHub Release. Use whenever the user asks to update or publish changes on GitHub
  in the JERIL&JERIL STUDIO workspace.
---

# GitHub Release Sync (JERIL&JERIL STUDIO)

Run this procedure whenever updating `535rdt/JERIL-JERIL-STUDIO` on GitHub so source code, GitHub Release `v1.0.0` attachments, and Vercel stay in sync.

## Prerequisites & Constraints

- Run `apk:build` and `desktop:build` **sequentially** (both run `vite build` into `dist/`).
- Set Windows SDK paths inline for Android Gradle builds:
  - `$env:JAVA_HOME = "C:\Program Files\Microsoft\jdk-21.0.11.10-hotspot"`
  - `$env:ANDROID_HOME = "C:\Users\Admin\AppData\Local\Android\Sdk"`
- Keep `graphify-out/` ignored in `.gitignore` so working tree stays clean.

## Steps

### 1. Rebuild Android APK
In PowerShell:
- Set `$env:JAVA_HOME` and `$env:ANDROID_HOME`
- Run `npm run apk:sync`
- Run `.\gradlew.bat assembleRelease --no-daemon` inside `android/`
- Copy `android/app/build/outputs/apk/release/app-release.apk` to `apk/JERIL-JERIL-STUDIO-1.0.0.apk`

### 2. Rebuild Windows Installers (.exe)
- Run `npm run desktop:build`
- Confirm both outputs updated in `release/`:
  - `release/JERIL-JERIL-STUDIO-Setup-1.0.0.exe`
  - `release/JERIL-JERIL-STUDIO-Portable-1.0.0.exe`

### 3. Commit, Push & Move Tag `v1.0.0`
- Check `git status -s`
- Update `README.md` if features/defaults changed
- `git add -A && git commit -m "<summary>"`
- `git push origin main`
- `git tag -f v1.0.0 && git push -f origin v1.0.0`

### 4. Recreate GitHub Release `v1.0.0` & Upload All Three Assets
Use the authenticated GitHub credential (`git credential fill` for `https://github.com`) against `535rdt/JERIL-JERIL-STUDIO`:
- If a release already exists for tag `v1.0.0`, **delete it** (`DELETE /repos/535rdt/JERIL-JERIL-STUDIO/releases/<id>`) before creating a fresh one (`POST /repos/535rdt/JERIL-JERIL-STUDIO/releases`) so GitHub updates `published_at` to the current time (instead of keeping the original timestamp in GitHub Mobile/Web)
- Upload each updated binary (`POST https://uploads.github.com/repos/535rdt/JERIL-JERIL-STUDIO/releases/<id>/assets?name=<filename>`) via `System.Net.Http.HttpClient` with `StreamContent`:
  - `JERIL-JERIL-STUDIO-1.0.0.apk` (`application/vnd.android.package-archive`)
  - `JERIL-JERIL-STUDIO-Setup-1.0.0.exe` (`application/vnd.microsoft.portable-executable`)
  - `JERIL-JERIL-STUDIO-Portable-1.0.0.exe` (`application/vnd.microsoft.portable-executable`)

## Verification

1. Query `GET /repos/535rdt/JERIL-JERIL-STUDIO/releases/tags/v1.0.0` and confirm all 3 assets show `state=uploaded` with current `size` and `updated_at`.
2. Confirm `git status -s` is clean.
3. Check Vercel `jeril-jeril-studio-p8fv` (`list_deployments`) to verify the pushed commit reached `READY`.
