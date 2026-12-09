import React from 'react';
import { CaretRight, ClockCounterClockwise, DeviceMobile, Gear } from '@phosphor-icons/react';
import type { NavItem } from '../components/Sidebar.tsx';

interface MobileMoreHubViewProps {
  onNavigateTab: (tabId: string) => void;
  onOpenDevices: () => void;
  /** Focus areas in mailbox order, followed by the remaining views. */
  focusItems: NavItem[];
  userEmail: string | null;
}

export const MobileMoreHubView: React.FC<MobileMoreHubViewProps> = ({
  onNavigateTab,
  onOpenDevices,
  focusItems,
  userEmail,
}) => {
  const sections: { title: string; items: { id: string; label: string; icon: NavItem['icon']; badge?: number; action: () => void }[] }[] = [
    {
      title: 'Focus areas',
      items: focusItems.map((i) => ({ ...i, action: () => onNavigateTab(i.id) })),
    },
    {
      title: 'Records and account',
      items: [
        { id: 'history', label: 'Activity log', icon: ClockCounterClockwise, action: () => onNavigateTab('history') },
        { id: 'devices', label: 'Devices', icon: DeviceMobile, action: onOpenDevices },
        { id: 'settings', label: 'Settings', icon: Gear, action: () => onNavigateTab('settings') },
      ],
    },
  ];

  return (
    <div className="mx-auto max-w-xl space-y-6 pb-20">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">More</h1>
        {userEmail && <p className="mt-1 font-mono-tech text-xs text-[var(--color-text-secondary)]">{userEmail}</p>}
      </div>

      {sections
        .filter((s) => s.items.length > 0)
        .map((section) => (
          <section key={section.title} aria-label={section.title}>
            <h2 className="mb-2 px-1 text-xs font-medium text-[var(--color-text-secondary)]">{section.title}</h2>
            <ul className="divide-y divide-[var(--color-border)] overflow-hidden rounded-lg bg-[var(--color-surface-main)]">
              {section.items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.id}>
                    <button
                      onClick={item.action}
                      className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--color-surface-hover)]"
                    >
                      <span className="flex min-w-0 items-center gap-3 text-sm font-medium">
                        <Icon className="h-5 w-5 shrink-0 text-[var(--color-text-secondary)]" aria-hidden />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="flex items-center gap-2">
                        {item.badge ? <span className="font-mono-tech text-xs text-[var(--color-text-secondary)]">{item.badge}</span> : null}
                        <CaretRight className="h-4 w-4 text-[var(--color-text-secondary)]" aria-hidden />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
    </div>
  );
};
