# Travel Rescue Sandbox (desktop)

Every prototype in one double-click app for Windows and Mac, running offline against its own
backend with sample data.

## For someone trying it

1. Download the zip for your computer from the latest **Travel Rescue Sandbox** release.
2. Unzip it and double-click **Travel Rescue Sandbox** (`.exe` on Windows, `.app` on Mac).
   - Windows SmartScreen: *More info → Run anyway* (the build isn't code-signed). A missing-DLL
     message means the Microsoft Visual C++ Redistributable needs installing.
   - Mac: right-click → *Open* the first time (the build isn't notarised).
3. Open any app from the launcher and use **Try the demo** on its sign-in screen.
4. To test the Android app against it: same Wi-Fi, then on the phone's sign-in screen tap
   *Backend: … · Change* and enter the address the launcher shows.

*Reset sample data* in the launcher starts over. Data lives in the user's app-data folder.

## How it's built

| Piece | Where it comes from |
|---|---|
| Launcher and process manager | `main.js`, `launcher/` (this folder) |
| The eight apps | each repo's static web build, pointed at `http://127.0.0.1:47210` |
| The backend | Convex's open-source local backend program, per platform |
| Sample data | a stopped, seeded backend: functions deployed, settings set (demo sign-in on, e-mail captured), `seed:run` |
| Runtime | Electron, per platform |

`package.sh <build-dir>` assembles the Windows, Mac (Apple silicon and Intel) and Linux packages.
The build directory and its inputs are described at the top of that script. Ports used:
backend 47210–47211, apps 47301–47308, all on 127.0.0.1 (the backend also listens on the local
network so a phone can reach it).
