## What this repository is

The console the platform team uses to look after every operator running on the platform —
the view from above all the white-label tenants.

| Tool | What it does |
|---|---|
| **Ops insights** | Ask in plain language — *"what's our take rate?"*, *"which operator is at risk?"*, *"is anyone running two payment providers?"* — and get an answer with the per-operator numbers it came from. Intent matching runs in the page; nothing is sent anywhere. |
| **Tenant health** | Every operator on one board — bookings value, platform net, take rate, live reservations, service level, rating, deposit disputes, incidents, supply — rolled into a health score with a *needs attention* list. |
| **Settlements** | Split any rental between everyone who touched it — the rescue point that handed it over, the one that took it back, couriers, storage, servicer, platform — using the backend's own fee rules. |
| **Release console** | Pick a repository and a bump; get the next version, the per-push checklist, a changelog entry and the git commands. |
| **Incident commander** | Classify severity from impact and scope, then get the response runbook, a status update draft and a post-mortem outline. |

## Screens

<img src="./docs/screenshots/01-insights.png" width="860" alt="Ops insights answering take rate and operator risk with cited numbers" />

| Tenant health | Settlements |
|:---:|:---:|
| <img src="./docs/screenshots/02-tenant-health.png" width="420" alt="Tenant health board" /> | <img src="./docs/screenshots/03-settlements.png" width="420" alt="Settlement split explorer" /> |
| **Release console** | **Incident commander** |
| <img src="./docs/screenshots/04-release.png" width="420" alt="Release console" /> | <img src="./docs/screenshots/05-incident.png" width="420" alt="Incident commander" /> |

## Run it

```bash
npm install
npm run dev          # http://localhost:5310
npm run build        # static files in dist/
npm run typecheck
```

**Data.** The backend's operator snapshot (`metrics.opsSnapshot`) is readable by platform staff
only. This console is getting platform-staff sign-in next (task W1.22 in the canonical task
log); until then it runs on its built-in sample snapshot, clearly labelled as such. Host it
privately either way — the numbers are commercially sensitive.
