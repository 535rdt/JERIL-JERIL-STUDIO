# JERIL&JERIL STUDIO

Product label designer, custom catalog manager, and **11.5 × 17.5 in** print sheet studio built for Web, Windows Desktop (`.exe`), and Android (`.apk`).

## Quick Links

- **Web App (Vercel):** https://jeril-jeril-studio-p8fv.vercel.app
- **GitHub Releases (`v1.0.0`):** https://github.com/535rdt/JERIL-JERIL-STUDIO/releases/tag/v1.0.0

## Downloads (`v1.0.0`)

| Platform | Package | Direct Download |
| --- | --- | --- |
| **Android** | Mobile APK (`JERIL-JERIL-STUDIO-1.0.0.apk`) | [Download APK](https://github.com/535rdt/JERIL-JERIL-STUDIO/releases/download/v1.0.0/JERIL-JERIL-STUDIO-1.0.0.apk) |
| **Windows (Installer)** | NSIS Setup (`JERIL-JERIL-STUDIO-Setup-1.0.0.exe`) | [Download Setup .exe](https://github.com/535rdt/JERIL-JERIL-STUDIO/releases/download/v1.0.0/JERIL-JERIL-STUDIO-Setup-1.0.0.exe) |
| **Windows (Portable)** | Standalone Portable (`JERIL-JERIL-STUDIO-Portable-1.0.0.exe`) | [Download Portable .exe](https://github.com/535rdt/JERIL-JERIL-STUDIO/releases/download/v1.0.0/JERIL-JERIL-STUDIO-Portable-1.0.0.exe) |

## Key Features

- **Single Card / Box Label Designer:** Drag-and-drop free positioning (inside and outside the card frame), corner resize handles, independent text sizes per label element, QR code generation, custom size matrix marks, and saveable named design presets.
- **Automatic Defaults:** Defaults to Manufacturer `SB`, Origin `MADE IN INDIA`, and Date of Mfg automatically populated from the system calendar (`MMM-YYYY`).
- **11.5 × 17.5 in Print Sheet Packer:** Automatically picks portrait or landscape for maximum label capacity, calculates remaining copies dynamically, overflows seamlessly across multiple sheets, and supports multi-select import from your saved product catalog.
- **Export & Print:** High-resolution PNG download, exact-dimension PDF export, and direct printing (desktop & native Android PrintManager).

## Local Development & Builds

```bash
# Web dev server
npm run dev

# Web production build
npm run build

# Windows Installer + Portable (.exe) -> release/
npm run desktop:build

# Android Release APK -> apk/JERIL-JERIL-STUDIO-1.0.0.apk
npm run apk:build
```
