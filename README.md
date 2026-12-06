# HomeHub (`dash`)

Self-hosted **Household & Homelab Command Center** built with Next.js 16, TypeScript, Vanilla CSS, and Node 22 SQLite (`node:sqlite`). Designed to run on the shared Docker `proxy` network behind Caddy (`http://dash.home.arpa`) alongside **Budget**, **GarageLog**, and **PinAtlas**.

## Features

- **Daily "Needs Attention" Briefing** — automatically surfaces overdue/due-soon car maintenance & registration/inspection deadlines (GarageLog), cash-flow buffer or overdraft alerts & unpaid bills (Budget), stopped VMs/LXCs or high host CPU/RAM/SSD usage (Proxmox VE), paused DNS protection (AdGuard Home), and unhealthy/stopped containers (Docker).
- **Household Apps Bento Grid** — live server-side BFF summaries from `http://budget:3000/api/summary`, `http://garage:3000/api/summary`, and `http://travel:3000/api/summary`, with a **Privacy Blur** toggle for financial amounts.
- **Homelab Quick-Launch Services** — pre-seeded with your `.home.arpa` stack (`Home Assistant`, `Jellyfin`, `Wyze Cams`, `Dockge`, `Proxmox VE`, `AdGuard Home`), live reachability indicators, and full CRUD management in Settings.
- **Infrastructure Telemetry** — live **Proxmox VE** host CPU/RAM/SSD meters & LXC/VM guest pills, **AdGuard Home** 24h DNS queries & block %, and **Docker Containers** status via a bundled read-only `tecnativa/docker-socket-proxy` sidecar (never mounts `/var/run/docker.sock` directly into the web container).
- **Shared Suite Switcher Bar** — seamless top navigation across **Dash**, **Budget**, **GarageLog**, and **PinAtlas**.
- **UI Settings Drawer + `.env` Overrides** — configure every integration and test live connectivity from the browser; secrets are stored locally in `./data/dash.db` and never sent back to the browser.
- **Light & Dark Themes** — warm archival stone light theme and deep slate dark theme matching your other apps.

## Deploy on VM `102 (docker)` (`http://dash.home.arpa`)

1. Clone into your apps folder on the Docker VM (`ops@192.168.86.53`):
   ```bash
   git clone https://github.com/bigbadcharlie/dash.git ~/homelab/apps/dash
   cd ~/homelab/apps/dash
   ```
2. Create `./data` (and optionally `.env` if you want to pre-fill credentials instead of configuring in the Settings drawer):
   ```bash
   mkdir -p data
   cp .env.example .env
   ```
3. Build and start (`dash` + read-only `docker-socket-proxy`):
   ```bash
   docker compose up -d --build
   ```
4. Update `~/homelab/proxy/Caddyfile` to point `http://dash.home.arpa` at `dash:3000` (and keep Homepage at e.g. `http://ops.home.arpa` if you want both):
   ```caddyfile
   http://dash.home.arpa {
       reverse_proxy dash:3000
   }
   ```
   Recreate Caddy (since `Caddyfile` is a single-file bind mount):
   ```bash
   docker compose -f ~/homelab/proxy/docker-compose.yml up -d --force-recreate
   ```

## Read-Only Proxmox VE API Token Setup (`192.168.86.50`)

Run these commands once on the Proxmox host (`root@192.168.86.50`) to create a strictly **read-only** `PVEAuditor` token:

```bash
pveum user add dash@pve --comment "Read-only homelab dashboard"
pveum aclmod / -user dash@pve -role PVEAuditor
pveum user token add dash@pve readonly --privsep=0
```

Copy the printed **Token ID** (`dash@pve!readonly`) and **Token Secret** into **Settings → Infrastructure → Proxmox VE** (or `.env`) and click **Test**.

## Pairing with Passcode-Protected Budget

If **Budget** has `APP_PASSCODE` enabled, set the same random string as:
- `DASHBOARD_TOKEN=<your-random-token>` in `~/homelab/apps/budget/.env`
- **Dashboard Token** in Dash **Settings → Personal Apps → Budget** (or `BUDGET_DASHBOARD_TOKEN` in `dash/.env`)

If Budget's passcode is off, no token is needed.
