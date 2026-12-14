---
description: Workspace release invariant ensuring GitHub updates also rebuild and attach APK, Setup EXE, and Portable EXE binaries.
---

# JERIL&JERIL STUDIO — GitHub Update Invariant

Whenever the user asks to **update on GitHub** (or push updates/releases for this repo), do NOT push source commits alone unless the user explicitly says to skip binary builds:

1. Rebuild **all three binaries** from the latest source (sequentially):
   - Android APK (`apk/JERIL-JERIL-STUDIO-1.0.0.apk`)
   - Windows Installer (`release/JERIL-JERIL-STUDIO-Setup-1.0.0.exe`)
   - Windows Portable (`release/JERIL-JERIL-STUDIO-Portable-1.0.0.exe`)
2. Commit and push to `origin/main` and move tag `v1.0.0`.
3. Replace all three assets on GitHub Release `v1.0.0` (`535rdt/JERIL-JERIL-STUDIO`) and verify their upload states and Vercel deployment status.

Follow the `github-release-sync` skill (`.agents/skills/github-release-sync/SKILL.md`) for exact environment variables, build commands, and verification steps.
