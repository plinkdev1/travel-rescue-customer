# Run the whole Travel Rescue system locally (sandbox)

Five apps + one backend, all sharing the same data. Book in the customer app and it shows up
live in Admin, the Partner queue, the Driver legs, and the Servicer queue — one Convex backend,
real-time.

## 0. Prerequisites (once)

- **Node ≥ 20** and **pnpm** (`npm i -g pnpm`).
- Repos on disk (clone the three + unzip the two new ones):
  - `travel-rescue-customer` (canonical — has the backend), `travel-rescue-admin`, `travel-rescue-partner`,
    `travel-rescue-servicer`, `travel-rescue-driver`.
- Install deps in each app folder once: `pnpm install`.
- Network: the backend needs egress to `*.convex.dev` (anonymous local deploy). The web apps load
  fonts + map tiles from CDNs (normal internet).

## 1. Terminal A — the backend (start this first)

```bash
cd travel-rescue-customer/packages/backend
# starts a local Convex backend on http://127.0.0.1:3210 and watches functions
CONVEX_AGENT_MODE=anonymous npx convex dev
```
Then **Terminal A2** (once, to load demo data — Lisbon + London, all roles, sample orders):
```bash
cd travel-rescue-customer/packages/backend
CONVEX_AGENT_MODE=anonymous npx convex run seed:run
```
Leave Terminal A running.

## 2. One terminal per app

Every app points at the same backend via an env var. Pick the line for your shell.

| Terminal | App | Folder | Command (macOS/Linux bash) | URL |
|---|---|---|---|---|
| B | **Customer** | `travel-rescue-customer/apps/customer` | `EXPO_PUBLIC_CONVEX_URL=http://127.0.0.1:3210 npx expo start --web --port 8081` | http://localhost:8081 |
| C | **Partner** | `travel-rescue-partner` | `EXPO_PUBLIC_CONVEX_URL=http://127.0.0.1:3210 npx expo start --web --port 8082` | http://localhost:8082 |
| D | **Servicer** | `travel-rescue-servicer` | `EXPO_PUBLIC_CONVEX_URL=http://127.0.0.1:3210 npx expo start --web --port 8083` | http://localhost:8083 |
| E | **Driver** | `travel-rescue-driver` | `EXPO_PUBLIC_CONVEX_URL=http://127.0.0.1:3210 npx expo start --web --port 8084` | http://localhost:8084 |
| F | **Admin** | `travel-rescue-admin` | `NEXT_PUBLIC_CONVEX_URL=http://127.0.0.1:3210 pnpm dev` | http://localhost:3000 |

### Windows PowerShell — set the env var first, then the command (same terminal)

```powershell
# Customer (Terminal B)
cd travel-rescue-customer\apps\customer
$env:EXPO_PUBLIC_CONVEX_URL="http://127.0.0.1:3210"; npx expo start --web --port 8081

# Partner (C)
cd ..\..\..\travel-rescue-partner
$env:EXPO_PUBLIC_CONVEX_URL="http://127.0.0.1:3210"; npx expo start --web --port 8082

# Servicer (D)
cd ..\travel-rescue-servicer
$env:EXPO_PUBLIC_CONVEX_URL="http://127.0.0.1:3210"; npx expo start --web --port 8083

# Driver (E)
cd ..\travel-rescue-driver
$env:EXPO_PUBLIC_CONVEX_URL="http://127.0.0.1:3210"; npx expo start --web --port 8084

# Admin (F)
cd ..\travel-rescue-admin
$env:NEXT_PUBLIC_CONVEX_URL="http://127.0.0.1:3210"; pnpm dev
```

> Press **`w`** in an Expo terminal to open the web build in your browser.

## 3. Try the end-to-end loop

1. **Customer** (8081): pick a Lisbon spot → book a kit → **Reserve** (test-mode charge). It appears in **Bookings**.
2. **Admin** (3000): see it in **Reservations**; watch **Fees & payouts** + **Overview** update. Change a rate in **Fees & payouts** or a colour in **White-label** → the apps reflect it.
3. **Driver** (8084): the delivery shows in **Available legs** → accept → **Broadcast location**.
4. **Customer** (8081): open the booking → **Track your kit** → see the driver move + chat.
5. **Servicer** (8083): after a return, the kit appears in the **service queue** → inspect → outcome → payout.
6. **Customer**: **Rate your trip** → the rating rolls into the provider's score.

## 4. Demo identities

No login yet (Convex Auth is next): each app auto-resolves its seeded demo user
(`demo.customer@`, `demo.admin@`, `demo.agent@`, `demo.driver@`, `demo.servicer@`). All five apps
read branding from `tenants.theme`, so the **White-label** editor in Admin restyles every app.

## 5. Mobile (optional)

Install **Expo Go**, run an app without `--web`, scan the QR. On a phone, `127.0.0.1` won't reach
your computer — start with `EXPO_PUBLIC_CONVEX_URL=http://<your-LAN-IP>:3210` instead.

## 6. Troubleshooting

- **Port in use** → change `--port` (Expo) or run Next on another port (`pnpm dev -- -p 3001`).
- **App shows no data** → confirm Terminal A is running + you ran the seed (step 1), and the
  app's `EXPO_PUBLIC_CONVEX_URL` / `NEXT_PUBLIC_CONVEX_URL` is `http://127.0.0.1:3210`.
- **Reset demo data** → `CONVEX_AGENT_MODE=anonymous npx convex run seed:run` again (clears + reseeds).
```
