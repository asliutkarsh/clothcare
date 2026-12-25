# Contributing

## Branches

`main` is always ready to release. It only takes commits that have passed both CI checks, "Website" and "Android app", and nobody can force-push to it or delete it. Those rules are in `.github/rulesets/main.json`, ready to import under Settings → Rules → Rulesets.

1. Branch from `main`. Name it after the kind of change: `feature/…`, `fix/…` or `chore/…`.
2. Commit in small steps, with messages that say what the commit does: "Add a filter for season".
3. Add a line to `CHANGELOG.md` under "Unreleased" if people will notice the change.
4. Push the branch and open a pull request. Merge it once the checks pass, then delete the branch.

Before you push:

```bash
npm test
npm run build
```

## Versions

ClothCare follows [Semantic Versioning](https://semver.org/). The version lives in `package.json`, and both the website and the Android app take it from there.

- **Patch** (0.2.0 → 0.2.1): fixes.
- **Minor** (0.2.0 → 0.3.0): new features.
- **Major** (0.x → 1.0.0): something people have to act on, such as backups from older versions no longer opening.

Keep the minor and patch numbers below 100, because Android's version code is built from them (1.2.3 becomes 10203).

## Releasing

1. On a branch, rename "Unreleased" in `CHANGELOG.md` to the new version and date, with a new empty "Unreleased" above it.
2. Raise the version on the same branch:

   ```bash
   npm version minor --no-git-tag-version
   ```

3. Merge the branch into `main`.

That's all. The Release workflow sees the new version, tests the code, builds the APK, checks its signature and version, tags the commit and publishes the APK under [Releases](https://github.com/asliutkarsh/clothcare/releases) with the notes from the changelog. Don't tag by hand.

If it fails, fix the cause and choose "Re-run all jobs", or start it again from the Actions tab.

Once the release is there, one command puts it live:

```bash
node scripts/publish.mjs 1.2.3
```

It only works from the latest `main`, and takes the APK from the release. It adds new files in `supabase/migrations` to the database, then publishes the MCP server, the website and the APK behind the download button, in that order. As soon as the APK is up, installed apps offer it as an update, with the headlines from `CHANGELOG.md`. Add `--dry` to see what it would do. Each part also has its own script, in case only one has to go out.

It needs `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_DOWNLOADS` (the KV namespace that holds the APK) and `SUPABASE_ACCESS_TOKEN`.

### The signing key

Phones only accept an update signed with the same key as the version they have. The key is not in this repository and can't be replaced, so keep a copy somewhere safe.

The workflow reads it from a repository secret called `ANDROID_SIGNING`, under Settings → Secrets and variables → Actions. The value is one line of text, made like this:

```bash
jq -cn --arg store "$(base64 -w0 clothcare-release.jks)" --arg password "$PASSWORD" --arg alias "$ALIAS" '$ARGS.named' | base64 -w0
```

### Never change these

Phones would refuse the update, or people would lose their clothes:

- the signing key
- the app ID, `app.clothcare.wardrobe`
- the app's internal address, `https://localhost`
