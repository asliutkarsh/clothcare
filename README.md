# ClothCare

[![CI](https://github.com/asliutkarsh/clothcare/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/asliutkarsh/clothcare/actions/workflows/ci.yml) [![Release](https://img.shields.io/github/v/release/asliutkarsh/clothcare)](https://github.com/asliutkarsh/clothcare/releases/latest) [![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**[Open the website](https://clothcare.pages.dev)** · **[Download the Android app](https://github.com/asliutkarsh/clothcare/releases/latest)**

A digital wardrobe: photograph what you own, shuffle and plan looks, keep laundry moving, pack for trips, see what each piece costs per wear and let go of what you don't wear. It runs as a website and as an Android app from the same code.

Everything is stored on the device. There are no accounts and no server yet. The only outside service is [Open-Meteo](https://open-meteo.com), for the weather, and only once a town is set.

## Run it

```bash
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm test` | Data tests |
| `npm run build` | Type check, then build the website into `dist/` |
| `npm run android:sync` | Build without the front page, then copy the result into the Android project |
| `cd android && ./gradlew assembleRelease` | Build the APK into `android/app/build/outputs/apk/release/` |

## Layout

- `src/data` holds the records and every rule about them (wearing, washing, planning, backups).
- `src/screens` has one file per screen, `src/components` the shared parts.
- `src/lib/mix.ts` picks shuffled looks and fills a week, `recap.ts` writes the recap, `cutout.ts` clears plain backgrounds and `poster.ts` draws the pictures people share. All of it runs on the device.
- `src/landing` is the website's front page. New visitors see it at `/` until they open the app, and it is always at `/welcome`. The Android app leaves it out.
- Movement in the app uses [Motion](https://motion.dev) (`src/components/motion.tsx`), and the front page uses [GSAP](https://gsap.com) (`src/landing/scenes.ts`). Both stay still for people who ask their device for less movement.
- `src/styles/tokens.css` holds the colours, type and spacing from the design canvas.
- `design/` holds the original screen designs, for reference.

## Contributing and releases

[CONTRIBUTING.md](CONTRIBUTING.md) covers branches, versions and how a release is made. [CHANGELOG.md](CHANGELOG.md) lists what changed. To report a security problem, see [SECURITY.md](SECURITY.md).

## License

The code is under the [MIT License](LICENSE). Some parts come with their own terms:

- The photos in `src/landing/photos` are from [Pexels](https://www.pexels.com/license/).
- The fonts (Geist, DM Sans, Fraunces and JetBrains Mono) are under the SIL Open Font License.
- GSAP, used on the front page, is free to use under its [own licence](https://gsap.com/standard-license).
