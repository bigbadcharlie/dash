import fs from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "dash.db");

declare global {
  var __dashDb: DatabaseSync | undefined;
}

const DEFAULT_SERVICE_LINKS = [
  {
    name: "Home Assistant",
    subtitle: "Smart home & Wyze cameras",
    url: "http://ha.home.arpa",
    check_url: "http://192.168.86.52:8123",
    category: "smart_home",
    icon: "home",
    sort_order: 10,
  },
  {
    name: "Jellyfin",
    subtitle: "Movies, shows & QSV streaming",
    url: "http://jellyfin.home.arpa",
    check_url: "http://192.168.86.54:8096/health",
    category: "media",
    icon: "tv",
    sort_order: 20,
  },
  {
    name: "Wyze Cams",
    subtitle: "wyze-bridge / go2rtc live feeds",
    url: "http://cams.home.arpa",
    check_url: "http://192.168.86.53:5080",
    category: "smart_home",
    icon: "camera",
    sort_order: 30,
  },
  {
    name: "Dockge",
    subtitle: "Docker Compose stack manager",
    url: "http://dockge.home.arpa",
    check_url: "http://dockge:5001",
    category: "infrastructure",
    icon: "boxes",
    sort_order: 40,
  },
  {
    name: "Proxmox VE",
    subtitle: "Hypervisor host (.50)",
    url: "https://pve.home.arpa:8006",
    check_url: "https://192.168.86.50:8006",
    category: "infrastructure",
    icon: "server",
    sort_order: 50,
  },
  {
    name: "AdGuard Home",
    subtitle: "LAN DNS & ad blocking (.51)",
    url: "http://dns.home.arpa",
    check_url: "http://192.168.86.51",
    category: "infrastructure",
    icon: "shield",
    sort_order: 60,
  },
] as const;

function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS service_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL,
      check_url TEXT,
      category TEXT NOT NULL DEFAULT 'other',
      icon TEXT NOT NULL DEFAULT 'globe',
      enabled INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 100,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const countRow = db
    .prepare("SELECT COUNT(*) AS count FROM service_links")
    .get() as { count: number };

  if ((countRow?.count ?? 0) === 0) {
    const insert = db.prepare(
      `
      INSERT INTO service_links (name, subtitle, url, check_url, category, icon, enabled, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `
    );
    for (const link of DEFAULT_SERVICE_LINKS) {
      insert.run(
        link.name,
        link.subtitle,
        link.url,
        link.check_url,
        link.category,
        link.icon,
        link.sort_order
      );
    }
  }
}

export function getDb(): DatabaseSync {
  if (globalThis.__dashDb) {
    return globalThis.__dashDb;
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  initSchema(db);
  globalThis.__dashDb = db;
  return db;
}

export function toPlain<T>(row: unknown): T | undefined {
  if (!row) return undefined;
  return { ...(row as Record<string, unknown>) } as T;
}

export function toPlainArray<T>(rows: unknown[]): T[] {
  return rows.map((row) => ({ ...(row as Record<string, unknown>) }) as T);
}
