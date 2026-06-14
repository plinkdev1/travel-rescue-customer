# Creating the two new satellite repos (Servicer + Driver)

These two apps were built this session but live in **new repos** that must be created manually
(repos can only be added to a Claude Code session at its start). Each is delivered as a ZIP with a
ready `.gitignore`, README, CHANGELOG and screenshots.

## 1. Create the empty GitHub repos

Create (private) under the `plinkdev1` org — no README/.gitignore/license (the ZIP has them):

- `plinkdev1/travel-rescue-servicer`
- `plinkdev1/travel-rescue-driver`

## 2. Unzip + push each

Run from where you unzipped each ZIP (folder contains `package.json`, `app/`, …):

```bash
# --- Servicer ---
cd travel-rescue-servicer
git init -b claude/funny-pascal-w7i21n
git add -A
git commit -m "v0.1.0 — Travel Rescue Servicer (maintenance) app"
git remote add origin https://github.com/plinkdev1/travel-rescue-servicer.git
git push -u origin claude/funny-pascal-w7i21n
# mirror to main (matches the rest of the ecosystem's flow)
git branch main && git push -u origin main

# --- Driver ---
cd ../travel-rescue-driver
git init -b claude/funny-pascal-w7i21n
git add -A
git commit -m "v0.1.0 — Travel Rescue Driver app"
git remote add origin https://github.com/plinkdev1/travel-rescue-driver.git
git push -u origin claude/funny-pascal-w7i21n
git branch main && git push -u origin main
```

## 3. Run them

Both consume the canonical Convex backend:

```bash
pnpm install
EXPO_PUBLIC_CONVEX_URL=http://127.0.0.1:3210 npx expo start --web
```

## 4. (Optional) add them to a future Claude Code session

When you start the next session, add these repos to its scope so I can push to them directly
(then this manual step is no longer needed).
