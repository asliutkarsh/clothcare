# ClothCare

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

## Releasing the Android app

1. Raise `version` in `package.json`. Android takes its version from there.
2. Put the signing details in `android/keystore.properties` (`storeFile`, `storePassword`, `keyAlias`). Git ignores this file and the key.
3. Run `npm run android:sync`, then `./gradlew assembleRelease`.
4. Put the new APK where the website serves it from. `VITE_APK` in `.env.production` holds that address.

Never change these after the first release, or phones will refuse the update or lose people's data:

- the signing key
- the app ID, `app.clothcare.wardrobe`
- the app's internal address, `https://localhost`
