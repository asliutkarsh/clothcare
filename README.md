# ClothCare

[![CI](https://github.com/asliutkarsh/clothcare/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/asliutkarsh/clothcare/actions/workflows/ci.yml) [![Release](https://img.shields.io/github/v/release/asliutkarsh/clothcare)](https://github.com/asliutkarsh/clothcare/releases/latest) [![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**[Open the website](https://clothcare.pages.dev)** · **[Download the Android app](https://github.com/asliutkarsh/clothcare/releases/latest)**

A digital wardrobe: photograph what you own, shuffle and plan looks, get dressed in the colours of a picture, keep a photo diary of what you wore, keep laundry moving, pack for trips, see what each piece costs per wear, weigh up the next thing before you buy it and let go of what you don't wear. It runs as a website and as an Android app from the same code.

Everything is stored on the device and works offline. An account is optional: sign in and the same wardrobe appears on every device, kept in a [Supabase](https://supabase.com) project. You can sign in with Google or with your email address. The only other outside service is [Open-Meteo](https://open-meteo.com), for the weather, and only once a town is set.

## Install it on Android

1. Download `ClothCare.apk` from [the website](https://clothcare.pages.dev/#android) or [Releases](https://github.com/asliutkarsh/clothcare/releases/latest), and open it.
2. Android asks once whether your browser may install apps. Allow it.
3. Google Play Protect may not know the app, because it isn't from the Play Store. Let it scan, or choose "More details" and then "Install anyway".

[SECURITY.md](SECURITY.md#check-the-android-app) has the fingerprint to check that a file is ours. New versions install over the old one and keep your wardrobe. From 0.10.0 on, the app tells you when there is one and gets it for you.

## Use it from Claude

ClothCare is also an MCP server, so an assistant can look through your wardrobe, plan looks and log what you wear. Add this address as a custom connector, then sign in when it asks:

```
https://clothcare.pages.dev/mcp
```

In Claude Code:

```bash
claude mcp add --transport http clothcare https://clothcare.pages.dev/mcp
```

It needs an account, because that's where the assistant reads from. A connected assistant can't delete clothes or photos, open the photos in the outfit diary, change how you sign in or close the account. The database enforces that, not the assistant. Disconnecting it in the app, under Settings, takes effect at once.

## Run it

```bash
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm test` | Data, sync and MCP server tests |
| `npm run build` | Type check, then build the website into `dist/`, with the public pages written out as plain HTML |
| `npm run build:mcp` | Bundle the MCP server into `dist-mcp/index.js` |
| `npm run android:sync` | Build without the front page, then copy the result into the Android project |
| `cd android && ./gradlew assembleRelease` | Build the APK into `android/app/build/outputs/apk/release/` |

## Layout

- `src/data` holds the records and every rule about them (wearing, washing, planning, backups).
- `src/data/sync.ts` keeps a device and an account the same, and explains how conflicts are settled. `src/lib/cloud.ts` is the only file that talks to Supabase, and `supabase/migrations` holds the tables and access rules.
- `supabase/functions/mcp` is the MCP server: `tools.ts` has the tools, `wardrobe.ts` reads and writes an account with the caller's own token, and `server.ts` checks who is asking. It uses the same rules as the app, from `src/data/rules.ts` and `src/data/shape.ts`.
- `scripts` publishes the website, the MCP server and the download. `scripts/worker.js` is what serves the website.
- `src/screens` has one file per screen, `src/components` the shared parts.
- `src/lib/mix.ts` picks shuffled looks and fills a week, `recap.ts` writes the recap, `cutout.ts` clears plain backgrounds and `poster.ts` draws the pictures people share. `capsule.ts` finds the few pieces that make the most looks, `tone.ts` names the colours in a photo, `wish.ts` weighs up something on the wishlist, and `reminder.ts` writes the Android app's daily reminder. `shared.ts` takes in photos and links from other apps: `src/sw.js` receives them on the website, and `ShareInPlugin.java` on Android. All of it runs on the device.
- `src/lib/ai.ts` lists the AI companies people can use with their own key and keeps the key in localStorage, `ask.ts` puts a question to any of them, and `readers.ts` has the questions. The Android app and the companies that answer web pages are reached directly; the others go through `/ai/` in `scripts/worker.js`, which passes a request on to a fixed address and keeps nothing.
- `src/lib/feel.ts` turns the answers to “How did it feel?” into what suggestions go by. `dry.ts` rates drying days, `missing.ts` finds the one piece that would add the most looks, and `year.ts` lays out a year in colours.
- `src/lib/season.ts` says when the season turns, and what to pack away and bring out.
- `src/lib/update.ts` asks `/app.json` whether there's a newer Android app, and `AppUpdatePlugin.java` downloads and checks it and opens Android's installer. If you build your own app, change the address in both that file and `src/lib/site.ts`.
- `src/lib/widget.ts` decides what the Android home screen widget says, and `LookWidget.java` draws it.
- `src/screens/Legal.tsx` has the privacy page and the terms. `scripts/prerender.mjs` writes them and the front page out as plain HTML, from `src/written.tsx`.
- `src/landing` is the website's front page. New visitors see it at `/` until they open the app, and it is always at `/welcome`. The Android app leaves it out.
- Movement in the app uses [Motion](https://motion.dev) (`src/components/motion.tsx`), and the front page uses [GSAP](https://gsap.com) (`src/landing/scenes.ts`). Both stay still for people who ask their device for less movement.
- `src/styles/tokens.css` holds the colours, type and spacing from the design canvas.
- `design/` holds the original screen designs, for reference.

## Your own accounts server

The app is set up for the ClothCare project on Supabase. To use another one, run the files in `supabase/migrations` in it, turn off "Confirm email" for now, and put its address and publishable key in `.env.local`:

```bash
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_KEY=sb_publishable_your_key
```

People sign in with a password until the project can send email. A forgotten password is reset with a recovery code, which people make in the app and keep themselves. To switch to codes by email, fill in the SMTP settings in Supabase under Authentication → Emails, then run `node scripts/email-on.mjs` to set up the emails, and `node scripts/email-on.mjs --switch` once a test has arrived. The app notices by itself. From then on passwords no longer work, and people who had one sign in again with a code.

Who runs the site and how to reach them is in `src/lib/site.ts`, and is shown on the privacy page and the terms. If you run your own copy, change it there, and set `VITE_CONTACT` to your own email address.

For “Continue with Google”, make a web client in the [Google Cloud console](https://console.cloud.google.com/auth/clients) with `https://your-project.supabase.co/auth/v1/callback` as its redirect address, and enter it under Authentication → Providers → Google. Set the site URL to your website, and add `app.clothcare.wardrobe://signed-in` to the redirect URLs for the Android app. Google sign-in only comes back to those addresses, so it doesn't work from `localhost` unless you add that too.

For assistants, turn on the OAuth server and dynamic client registration under Authentication, set the authorization path to `/connect/allow` and the site URL to your website, then run `npm run build:mcp` and `node scripts/publish-mcp.mjs` with `SUPABASE_PROJECT` and `SUPABASE_ACCESS_TOKEN` set. The function reads `CLOTHCARE_KEY` (the publishable key) and `CLOTHCARE_MCP` (the address people use) from its secrets.

The publishable key is meant to be public. What an account can reach is decided by the row level security rules in the migrations.

## Contributing and releases

[CONTRIBUTING.md](CONTRIBUTING.md) covers branches, versions and how a release is made. [CHANGELOG.md](CHANGELOG.md) lists what changed. To report a security problem, see [SECURITY.md](SECURITY.md).

## License

The code is under the [MIT License](LICENSE). Some parts come with their own terms:

- The photos in `src/landing/photos` are from [Pexels](https://www.pexels.com/license/).
- The fonts (Geist, DM Sans, Fraunces and JetBrains Mono) are under the SIL Open Font License.
- GSAP, used on the front page, is free to use under its [own licence](https://gsap.com/standard-license).
