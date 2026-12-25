# Security

Please don't open a public issue for a security problem. Use [Report a vulnerability](https://github.com/asliutkarsh/clothcare/security/advisories/new) instead, which only the maintainer can see. If that page isn't available, open an issue that says you have a security report, without the details.

Fixes go into the latest version, so check that you have it first. The version is at the bottom of Settings.

The most useful reports are about one account reaching another's records or photos, a wardrobe leaving a device that isn't signed in, a backup opening without its passphrase, or an APK that isn't ours passing as ClothCare.

## Check the Android app

Every version is signed with the same key. Its certificate has this SHA-256 fingerprint:

```
52:7B:6B:AB:19:B1:66:38:CF:78:AA:2F:D4:DE:2F:DD:17:4B:7C:E4:36:2B:C5:A7:2B:C8:06:C3:18:37:C8:AD
```

To check a file you downloaded, use `apksigner` from the Android SDK build tools and compare:

```bash
apksigner verify --print-certs ClothCare-*.apk
```

Android itself refuses an update that is signed with another key, so once the real app is installed, a copy can't replace it. Only download it from [clothcare.pages.dev](https://clothcare.pages.dev) or from [Releases](https://github.com/asliutkarsh/clothcare/releases).

## Keys in the code

The Supabase address and publishable key in the code are public by design. The access rules are in `supabase/migrations`.
