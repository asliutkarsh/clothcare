# Security

Please don't open a public issue for a security problem. Use [Report a vulnerability](https://github.com/asliutkarsh/clothcare/security/advisories/new) instead, which only the maintainer can see. If that page isn't available, open an issue that says you have a security report, without the details.

Fixes go into the latest version, so check that you have it first. The version is at the bottom of Settings.

The most useful reports are about one account reaching another's records or photos, a wardrobe leaving a device that isn't signed in, a backup opening without its passphrase, or an APK that isn't ours passing as ClothCare.

The Supabase address and publishable key in the code are public by design. The access rules are in `supabase/migrations`.
