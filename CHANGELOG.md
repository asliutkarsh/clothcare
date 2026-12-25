# Changelog

What changed in each version, for the people who use ClothCare. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.11.0] - 2026-12-25

### Added

- **Suggestions that learn from you.** The day after you wear a look, Today asks how it felt: too cold, just right or too warm, and whether you loved it. Two taps, or wave it away.
  - A look that left you cold isn't suggested again on a day like that. If you often feel the cold, every suggestion dresses you for a cooler day.
  - What you love comes up more, and what isn't for you comes up less. Insights shows what feels right, and the calendar has your answers.
  - You can switch the question off in Settings.
- **Good drying days.** The laundry page says which day to hang the wash out. It looks at sun, wind and dry air, not only at rain. You need to have set your town.
- **A mending list.** Note a loose button or a stuck zip on a piece. It goes on the list in the laundry room, and it isn't suggested until you say it's fixed.
- **The missing piece.** The one thing that would make the most new looks with what you own, or word that you need nothing. It also shows what's hard to match, before you buy anything. It's under Ideas.
- **A year in colour.** Every day in the colours you wore, to look back on or share as a picture. Also under Ideas.
- **A recovery code.** Save it once, and you can set a new password if you forget yours. You find it on Today or in Settings, if you sign in with a password.
- An address to write to, on the privacy page and at the bottom of the website.

## [0.10.0] - 2026-12-25

### Added

- **Updates from inside the Android app.** When there's a new version, Today says so. You see what's new, tap Update, and Android's own installer does the rest. Your wardrobe stays as it is.
  - Settings has "Check now", and a switch for the daily look. Nothing about you goes with the question.
  - The app checks the download before it opens the installer, and Android only accepts an update signed with the same key.
  - You need to install this version by hand one last time. After that the app does it.

### Changed

- People who have been to the website before no longer load the front page's pictures.

## [0.9.0] - 2026-12-25

### Added

- **AI features, with your own key.** Choose Gemini, Claude, OpenAI, OpenCode, OpenCode Go, Azure or Cloudflare, paste your API key, and pick a model. The key stays in this browser or this app: it isn't in your account, in a backup or on your other devices. Everything is off until you add one. It's under Settings, and under More on a phone.
  - **Fill in from the photo.** Name, category, colour, fabric and season of a new piece, or of a whole pile at once.
  - **Read the care label** from a photo, for the laundry loads and your care notes.
  - **Find my pieces.** Take a mirror photo for the diary, and what you have on gets ticked.
  - **Ask.** "Dinner tonight, a bit dressed up" gives you looks from what's clean, with the reason. "I wore the grey jeans, spilled coffee on the tee" gets logged, and the tee goes to the laundry.
  - **From a receipt.** A photo of a receipt or the text of an order email becomes pieces with sizes, prices and the date.
  - You always see what it came up with before anything is saved, and most of it can be undone.
- **Season swap.** When the weather turns, Today says so. It lists what to bring out and what to pack away, leaves out what you've planned to wear, and remembers which box each piece is in. Find it under Ideas.
- **Terms of use**, and more on the privacy page: who runs ClothCare and how to reach them, who hosts it, and that accounts are for people aged 18 and over.
- **Signing in with a code from an email** is ready, and replaces the password once ClothCare can send email.
- The front page, the privacy page and the terms can be read before the app has loaded, and by search engines and link previews.

### Security

- The website now tells your browser which scripts it may run and which addresses it may talk to, so nothing else can get at your wardrobe or your key.
- The fingerprint of the Android app's signing key is in SECURITY.md, so you can check a download.

## [0.8.0] - 2026-12-25

### Added

- **Ideas**, a new page with different ways into the clothes you already have:
  - **Today's dare.** One forgotten piece a day, with a button that builds a look round it.
  - **Look from a picture.** Pick a sunset, a film still or someone's outfit, and get dressed in its colours. Tap the picture to add a colour, tap a colour to leave it out. The picture stays on your device and isn't kept. You can also share one straight to ClothCare.
  - **Capsule maker.** The few pieces that make the most looks together, for warm or cold days. Lock what you want in, swap what you don't, then pack them for a trip or live on them for ten days.
  - **Challenges.** Ten pieces for ten days, a week without repeats, or five pieces you forgot. What you log keeps the score, and there are always days to spare.
- **On this day.** Today and the diary remember what you wore a year ago, or a month ago if there's a photo.
- **Laundry sorted into loads** by care label and colour, with the temperature to set. Your care notes are read for it, and you can set the label yourself on each piece.
- **Sell it.** Writes a listing from what you've logged, with a price to start from. Copy it, or share it with the photos.
- **A home screen widget** for Android: today's look, with a "Wore it" button. Add it from Settings.

## [0.7.0] - 2026-12-25

### Added

- **Wash after a few wears.** Jeans don't need a wash every time. Set a number for a category or for a single piece, and it goes on the wash pile when it gets there. Each piece shows how many wears it has had since its last wash, and the laundry offers pieces that could fill up a load.
- **Outfit diary.** Add a photo to any day you logged, or start from a photo and tick what you have on. Your photos show up in the calendar and on Today, and the diary has all of them by month. Backups and your account keep them too.
- **Share to ClothCare.** Choose ClothCare in the share menu of your gallery or a shop. A photo can become a piece, a day in your diary or a wish, several photos become several pieces, and a link from a shop fills in the wishlist for you. On the website this works once it's installed, in browsers that support it.
- **Your account is behind your picture**, at the top right on the website, with your settings and signing out. In the app, signing out is under More.

### Fixed

- Rows in the laundry fill their column again, and long care notes no longer run past the edge.

### Security

- An assistant you have connected can't open the photos in your diary, and can't remove a day that has one.

## [0.6.0] - 2026-12-25

### Added

- **Continue with Google**, on the website, in the Android app and when you connect an assistant. If you already have an account with the same email address, Google opens that one, with everything in it.
- **A way back in** if you forgot your password: choose Google, if it's the same address. You can set a password again in Settings.

### Changed

- The first time you use Google with an account that had a password, the old password stops working and your other devices ask you to sign in again. Google has shown the address is yours, and a password on its own never did.

### Security

- A device or assistant that has been signed out can no longer read or change anything, from that moment. Before, a signed-out device could carry on for up to an hour.

## [0.5.0] - 2026-12-25

### Added

- **A proper start.** New people can make an account or sign in on the first page, say who they are, and tap the basics they already own instead of typing them in. Every step can be skipped, and you can still use ClothCare without an account.
- **A short tour** that points at the real screen, and a list of first things to do. You can see the tour again from Settings.
- **Ask Claude about your wardrobe.** Connect Claude, or another assistant that supports MCP, and ask what to wear, have it plan your week or log what you wore. It can't delete your clothes or photos, and you can disconnect it at any time.
- **Clothes budget.** Set a monthly amount on the wishlist, see what's left, and get a note when a wish would go over it.

## [0.4.0] - 2026-12-24

### Added

- **Add many at once.** Choose up to 60 photos and each becomes a piece. Sort them in a tap, clean every background together, and leave the names to the app if you like.
- **Colours from photos.** The colour is filled in for you when the photo makes it clear, and you can always change it.
- **Wishlist.** Put something here before you buy it to see what you own that's like it, what it goes with and what each wear would cost. What you decide against is added up as money not spent.
- **Lent, in repair or stored.** Note who has a piece or where it is. Suggestions and the laundry leave it out until it's back, and you're told when it's due.
- **Daily reminder** in the Android app: what's planned and whether it's clean. It's off until you switch it on in Settings.

### Changed

- Pieces that are away no longer count as unworn.

## [0.3.0] - 2026-12-24

### Added

- **Accounts and sync**, if you want them. Sign in on your phone and the website to share one wardrobe, photos included. A change on one shows up on the other in about a second, and everything still works offline.
- A privacy page that says what is kept, where, and how to delete it.

### Changed

- "Delete everything" and restoring a backup also apply to your account when you're signed in.

## [0.2.0] - 2026-12-24

### Added

- **Shuffle** builds an outfit from what's clean. Lock the pieces you like and spin the rest.
- **Plan my week** fills the empty days in one tap.
- **Clean background** lifts a photographed piece off a plain wall.
- **Share picture** turns a look into an image to send.
- **Let it go** shows what you haven't worn, and keeps the record of what you sold or gave away.
- **Recap** plays your month or year as a short story.
- A front page for new visitors, with a direct download of the Android app.
- Movement throughout the app, which stays still for people who ask their device for less of it.

### Changed

- A piece now has 60 days before it counts as unworn.

## [0.1.0] - 2026-12-24

### Added

- The first version, as a website and an Android app: wardrobe, outfits, calendar, laundry, trips with packing lists, insights with cost per wear, weather, and backups with an optional passphrase.

[Unreleased]: https://github.com/asliutkarsh/clothcare/compare/v0.10.0...HEAD
[0.10.0]: https://github.com/asliutkarsh/clothcare/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/asliutkarsh/clothcare/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/asliutkarsh/clothcare/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/asliutkarsh/clothcare/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/asliutkarsh/clothcare/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/asliutkarsh/clothcare/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/asliutkarsh/clothcare/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/asliutkarsh/clothcare/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/asliutkarsh/clothcare/compare/4f88df0...v0.2.0
[0.1.0]: https://github.com/asliutkarsh/clothcare/tree/4f88df0
