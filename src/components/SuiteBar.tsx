"use client";

import { Compass, LayoutDashboard, Terminal, Wallet, Wrench } from "lucide-react";

interface SuiteBarProps {
  urls: {
    dash: string;
    budget: string;
    garage: string;
    travel: string;
    ops?: string;
  };
}

export function SuiteBar({ urls }: SuiteBarProps) {
  const apps = [
    { id: "dash", label: "Dash", href: urls.dash || "https://dash.home.arpa", icon: LayoutDashboard },
    { id: "budget", label: "Budget", href: urls.budget || "https://budget.home.arpa", icon: Wallet },
    { id: "garage", label: "GarageLog", href: urls.garage || "https://garage.home.arpa", icon: Wrench },
    { id: "travel", label: "PinAtlas", href: urls.travel || "https://travel.home.arpa", icon: Compass },
  ] as const;

  const opsHref = urls.ops || "https://ops.home.arpa";

  return (
    <div className="suite-bar" role="navigation" aria-label="Homelab suite switcher">
      <div className="suite-bar-inner">
        <span className="suite-bar-label">Homelab Suite</span>
        <div className="suite-bar-links">
          {apps.map((app) => {
            const Icon = app.icon;
            if (app.id === "dash") {
              return (
                <span key={app.id} className="suite-bar-link active" aria-current="page">
                  <Icon size={13} />
                  {app.label}
                </span>
              );
            }
            return (
              <a key={app.id} href={app.href} className="suite-bar-link">
                <Icon size={13} />
                {app.label}
              </a>
            );
          })}
          <span className="suite-bar-divider" aria-hidden="true" />
          <a
            href={opsHref}
            target="_blank"
            rel="noreferrer"
            className="suite-bar-link suite-bar-link-ext"
            title="Semaphore UI (Ops & Patching)"
          >
            <Terminal size={13} />
            Ops
          </a>
        </div>
      </div>
    </div>
  );
}
