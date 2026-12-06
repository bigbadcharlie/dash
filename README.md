# HomeHub (`dash`)

Self-hosted **Household & Homelab Command Center** built with Next.js 16, TypeScript, Vanilla CSS, and Node 22 SQLite (`node:sqlite`). Designed to run on the shared Docker `proxy` network behind Caddy (`http://dash.home.arpa`) alongside **Budget**, **GarageLog**, and **PinAtlas**.

## Features

- **Daily "Needs Attention" Briefing** — automatically surfaces overdue/due-soon car maintenance & registration/inspection deadlines (GarageLog), cash-flow buffer or overdraft alerts & unpaid bills (Budget), stopped VMs/LXCs or high host CPU/RAM/SSD usage (Proxmox VE), paused DNS protection (AdGuard Home), and unhealthy/stopped containers (Docker).
- **Household Apps Bento Grid** — live server-side BFF summaries from `http://budget:3000/api/summary`, `http://garage:3000/api/summary`, and `http://travel:3000/api/summary`, with a **Privacy Blur** toggle for financial amounts.
- **Homelab Quick-Launch Services** — pre-seeded with your `.home.arpa` stack (`Home Assistant`, `Jellyfin`, `Wyze Cams`, `Dockge`, `Proxmox VE`, `AdGuard Home`), live reachability indicators, and full CRUD management in Settings.
- **Infrastructure Telemetry** — live **Proxmox VE** host CPU/RAM/SSD meters & LXC/VM guest pills, **AdGuard Home** 24h DNS queries & block %, and **Docker Containers** status via a bundled read-only `tecnativa/docker-socket-proxy` sidecar (never mounts `/var/run/docker.sock` directly into the web container).
- **Dynamic Infrastructure Topology Visualizer** — toggleable **Overview | Topology** view in the top bar that automatically maps your live LAN, AdGuard DNS, Caddy `*.home.arpa` reverse-proxy routes (`GET /caddy`), Proxmox VMs/LXCs, and Docker networks/stacks with interactive path highlighting and a click-to-inspect side panel.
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

## Host Updater Setup (Per-Container "Pull & Rebuild" Buttons)

To enable one-click **Pull & Rebuild** buttons on your apps and containers without giving `dash` write access to `/var/run/docker.sock`, run the bundled zero-dependency Python 3 updater daemon on VM `102` as your `ops` user:

```bash
cd ~/homelab/apps/dash/host-updater
cp .env.example .env
# Generate a random token and write it into .env:
TOKEN=$(openssl rand -hex 24)
sed -i "s/^UPDATER_TOKEN=.*/UPDATER_TOKEN=$TOKEN/" .env
chmod 600 .env
echo "Save this token for Dash Settings: $TOKEN"

# Install and start the systemd unit:
sudo cp homelab-updater.service /etc/systemd/system/homelab-updater.service
sudo systemctl daemon-reload
sudo systemctl enable --now homelab-updater
sudo systemctl status homelab-updater --no-pager
```

Then open **Dash → Settings → Infrastructure → Host Updater (Pull & Rebuild)**:
- **Updater Endpoint:** `http://host.docker.internal:9410`
- **Shared Token:** paste the `$TOKEN` printed above
- Click **Test** → **Save Changes**

> Security: `updater.py` binds only to `172.17.0.1:9410` (Docker bridge — unreachable from `192.168.86.0/24`), requires `Authorization: Bearer <UPDATER_TOKEN>`, and only permits `git pull --ff-only && docker compose up -d --build` (or `docker compose pull && docker compose up -d` for non-git stacks) on direct subdirectories of `/home/ops/homelab/apps` plus read-only Trivy scan reporting from `/home/ops/.cache/trivy/last-scan.json`.

## Semaphore UI & Trivy Integration (`https://ops.home.arpa`)

To surface your Ansible task templates, one-click task launching with live logs, failed-task alerts, and Trivy container CVE summaries in the **Security & Ops** card:

1. Open Semaphore UI (`https://ops.home.arpa`) → **Account → API Tokens → New Token** and copy the generated token.
2. Open **Dash → Settings → Infrastructure → Semaphore UI (Ops & Patching)**:
   - **Internal URL:** `http://semaphore:3000` (reachable over the shared Docker `proxy` network)
   - **Browser URL:** `https://ops.home.arpa`
   - **API Token:** paste your Semaphore API token
   - **Project ID:** leave blank to auto-detect your first project
   - Click **Test** → **Save Changes**
3. Restart `homelab-updater` (`sudo systemctl restart homelab-updater`) after pulling the latest `dash` repo so the `GET /trivy` endpoint serves `/home/ops/.cache/trivy/last-scan.json`.

## Untitled Merchant (Firebase Production Summary API)

To stream live aggregate inventory, open orders, and Square / eBay / Poshmark sync health into HomeHub without exposing customer PII or write permissions:

1. Expose a read-only `GET` endpoint (Next.js `/api/summary` or Firebase HTTPS Cloud Function) that verifies `Authorization: Bearer <DASHBOARD_SUMMARY_TOKEN>` using `crypto.timingSafeEqual` and returns JSON (all sections optional):
   ```json
   {
     "generatedAt": "2026-12-06T20:00:00Z",
     "currencySymbol": "$",
     "inventory": {
       "totalItems": 340,
       "activeCount": 312,
       "draftCount": 28,
       "lowStockCount": 6,
       "outOfStockCount": 2,
       "unsyncedCount": 0
     },
     "orders": {
       "pendingFulfillment": 3,
       "todayCount": 4,
       "mtdCount": 42,
       "mtdRevenue": 3890.5
     },
     "channels": [
       { "key": "square", "name": "Square", "status": "ok", "listedCount": 312, "errorCount": 0, "lastSyncAt": "2026-12-06T19:55:00Z" },
       { "key": "ebay", "name": "eBay", "status": "ok", "listedCount": 285, "pendingCount": 2, "errorCount": 0, "lastSyncAt": "2026-12-06T19:52:00Z" },
       { "key": "poshmark", "name": "Poshmark", "status": "warn", "listedCount": 190, "errorCount": 1, "lastSyncAt": "2026-12-06T18:10:00Z", "detail": "1 listing needs relist" }
     ],
     "alerts": []
   }
   ```
2. Open **Dash → Settings → Production → Live Store Metrics**, enter your endpoint URL and Bearer token, click **Test**, then **Save Changes**.
