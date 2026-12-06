"use client";

import { Compass, LayoutDashboard, Wallet, Wrench } from "lucide-react";

interface SuiteBarProps {
  urls: {
    dash: string;
    budget: string;
    garage: string;
    travel: string;
  };
}

export function SuiteBar({ urls }: SuiteBarProps) {
  const apps = [
    { id: "dash", label: "Dash", href: urls.dash || "http://dash.home.arpa", icon: LayoutDashboard },
    { id: "budget", label: "Budget", href: urls.budget || "http://budget.home.arpa", icon: Wallet },
    { id: "garage", label: "GarageLog", href: urls.garage || "http://garage.home.arpa", icon: Wrench },
    { id: "travel", label: "PinAtlas", href: urls.travel || "http://travel.home.arpa", icon: Compass },
  ] as const;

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
        </div>
      </div>
    </div>
  );
}
