import React from 'react';
import {
  Briefcase,
  ChatCircle,
  ClockCounterClockwise,
  Gear,
  GitPullRequest,
  GraduationCap,
  MagnifyingGlass,
  Newspaper,
  ShieldWarning,
  SidebarSimple,
  SignOut,
  SquaresFour,
  Tray,
  X,
} from '@phosphor-icons/react';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  badge?: number;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

import { FocusArea, FocusAreaId, MailboxProfile } from '../lib/mailboxProfile.ts';

const AREA_VIEW: Record<FocusAreaId, { tab: string; icon: NavItem['icon'] } | null> = {
  OSS: { tab: 'oss', icon: GitPullRequest },
  ACADEMIC: { tab: 'personal', icon: GraduationCap },
  PERSONAL: { tab: 'personal', icon: GraduationCap },
  CAREER: { tab: 'career', icon: Briefcase },
  NEWSLETTER: { tab: 'newsletters', icon: Newspaper },
  PROMOTION: { tab: 'newsletters', icon: Newspaper },
  FINANCIAL: null, // no dedicated view yet
};

/** View id that shows a focus area, or null when no dedicated view exists. */
export const areaTabId = (id: FocusAreaId): string | null => AREA_VIEW[id]?.tab ?? null;

/** Every focus view that exists, used for the "More" list so nothing is unreachable. */
const ALL_FOCUS: NavItem[] = [
  { id: 'oss', label: 'Open source', icon: GitPullRequest },
  { id: 'personal', label: 'School and personal', icon: GraduationCap },
  { id: 'career', label: 'Career', icon: Briefcase },
  { id: 'newsletters', label: 'Newsletters', icon: Newspaper },
];

/** Turns profile areas into nav items; areas sharing a view (school + personal) merge into one entry. */
function areasToItems(areas: FocusArea[]): NavItem[] {
  const items: NavItem[] = [];
  for (const area of areas) {
    const view = AREA_VIEW[area.id];
    if (!view) continue;
    const badge = area.needsAction || area.unread;
    const existing = items.find((i) => i.id === view.tab);
    if (existing) {
      existing.badge = (existing.badge ?? 0) + badge;
      continue;
    }
    const label =
      view.tab === 'personal' ? 'School and personal' : view.tab === 'newsletters' ? 'Newsletters' : area.label;
    items.push({ id: view.tab, label: view.tab === 'newsletters' || view.tab === 'personal' ? label : area.label, icon: view.icon, badge });
  }
  return items;
}

export interface NavModel {
  groups: NavGroup[];
  /** Focus views not in the main list; always reachable. */
  more: NavItem[];
  /** Shown instead of the Focus group before KAIRO has learned the mailbox. */
  note: string | null;
}

export function buildNavModel(priorityCount: number, profile: MailboxProfile): NavModel {
  const focus = areasToItems(profile.areas);
  const more = ALL_FOCUS.filter((f) => !focus.some((i) => i.id === f.id));
  const learned = profile.sampleSize > 0;
  const groups: NavGroup[] = [
    {
      title: 'Inbox',
      items: [
        { id: 'overview', label: 'Overview', icon: SquaresFour },
        { id: 'priority', label: 'Priority', icon: ShieldWarning, badge: priorityCount },
        { id: 'all', label: 'All mail', icon: Tray },
      ],
    },
    ...(learned && focus.length > 0 ? [{ title: 'Focus', items: focus }] : []),
    {
      title: 'Ask',
      items: [
        { id: 'search', label: 'Search', icon: MagnifyingGlass },
        { id: 'chat', label: 'Chat with KAIRO', icon: ChatCircle },
      ],
    },
    {
      title: 'Records',
      items: [
        { id: 'history', label: 'Activity log', icon: ClockCounterClockwise },
        { id: 'settings', label: 'Settings', icon: Gear },
      ],
    },
  ];
  return {
    groups,
    more: learned && focus.length > 0 ? more : [],
    note: learned ? null : 'KAIRO learns which areas matter to you after your first sync.',
  };
}

interface SidebarProps {
  groups: NavGroup[];
  more: NavItem[];
  note: string | null;
  activeTab: string;
  collapsed: boolean;
  /** Mobile drawer state; ignored on md and up. */
  mobileOpen: boolean;
  inert: boolean;
  onSelect: (id: string) => void;
  onToggleCollapsed: () => void;
  onCloseMobile: () => void;
  onOpenCommandMenu: () => void;
  account: { name: string; email: string } | null;
  onSignOut: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  groups,
  more,
  note,
  activeTab,
  collapsed,
  mobileOpen,
  inert,
  onSelect,
  onToggleCollapsed,
  onCloseMobile,
  onOpenCommandMenu,
  account,
  onSignOut,
}) => (
  <aside
    aria-label="Primary"
    inert={inert ? true : undefined}
    className={`fixed inset-y-0 left-0 z-40 flex flex-col bg-[var(--color-surface-main)] border-r border-[var(--color-border)] transition-[transform,width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] md:static ${
      collapsed ? 'w-72 md:w-16' : 'w-72 md:w-64'
    } ${mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}
  >
    <div className="flex h-14 shrink-0 items-center justify-between px-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <div
          aria-hidden="true"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[var(--color-text-primary)] text-sm font-semibold text-[var(--color-canvas)]"
        >
          K
        </div>
        <span className={`truncate text-base font-semibold tracking-tight ${collapsed ? 'md:hidden' : ''}`}>KAIRO</span>
      </div>
      <div className="flex items-center">
        <button
          onClick={onToggleCollapsed}
          className="hidden h-9 w-9 items-center justify-center rounded-md text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] md:flex"
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          aria-expanded={!collapsed}
        >
          <SidebarSimple className="h-5 w-5" aria-hidden />
        </button>
        <button
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="flex h-11 w-11 items-center justify-center rounded-md text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] md:hidden"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
    </div>

    <div className="px-3 pb-2">
      <button
        onClick={() => {
          onCloseMobile();
          onOpenCommandMenu();
        }}
        aria-label="Open command menu"
        title="Command menu (Ctrl+K)"
        className={`flex h-9 w-full items-center gap-2 rounded-md bg-[var(--color-surface-secondary)] px-2.5 text-sm text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)] ${
          collapsed ? 'md:justify-center md:px-0' : ''
        }`}
      >
        <MagnifyingGlass className="h-4 w-4 shrink-0" aria-hidden />
        <span className={`flex-1 text-left ${collapsed ? 'md:hidden' : ''}`}>Jump to</span>
        <kbd className={`font-mono-tech text-xs ${collapsed ? 'md:hidden' : ''}`}>Ctrl K</kbd>
      </button>
    </div>

    <nav aria-label="Workspace" className="flex-1 space-y-4 overflow-y-auto px-3 py-2">
      {groups.map((group) => (
        <React.Fragment key={group.title}>
        <div>
          <div className={`px-2.5 pb-1 text-xs font-medium text-[var(--color-text-tertiary)] ${collapsed ? 'md:sr-only' : ''}`}>
            {group.title}
          </div>
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <li key={item.id}>
                  <button
                    onClick={() => onSelect(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    aria-label={collapsed ? item.label : undefined}
                    title={collapsed ? item.label : undefined}
                    className={`flex h-10 w-full items-center gap-2.5 rounded-md px-2.5 text-sm md:h-9 ${
                      collapsed ? 'md:justify-center md:px-0' : ''
                    } ${
                      isActive
                        ? 'bg-[var(--color-surface-secondary)] font-semibold text-[var(--color-text-primary)]'
                        : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]'
                    }`}
                  >
                    <Icon className="h-5 w-5 shrink-0" aria-hidden />
                    <span className={`flex-1 truncate text-left ${collapsed ? 'md:hidden' : ''}`}>{item.label}</span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span className={`font-mono-tech text-xs text-[var(--color-text-secondary)] ${collapsed ? 'md:hidden' : ''}`}>
                        {item.badge}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        {group.title === 'Inbox' && note && !collapsed && (
          <p className="px-2.5 text-xs text-[var(--color-text-secondary)]">{note}</p>
        )}
        {group.title === 'Focus' && more.length > 0 && !collapsed && (
          <details className="px-0">
            <summary className="cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-medium text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)]">
              More areas
            </summary>
            <ul className="mt-1 space-y-0.5">
              {more.map((item) => (
                <li key={item.id}>
                  <button
                    onClick={() => onSelect(item.id)}
                    aria-current={activeTab === item.id ? 'page' : undefined}
                    className={`flex h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-sm ${
                      activeTab === item.id
                        ? 'bg-[var(--color-surface-secondary)] font-semibold'
                        : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]'
                    }`}
                  >
                    <item.icon className="h-5 w-5 shrink-0" aria-hidden />
                    <span className="truncate">{item.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
        </React.Fragment>
      ))}
    </nav>

    {account && (
      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--color-border)] p-3">
        <div className={`min-w-0 ${collapsed ? 'md:hidden' : ''}`}>
          <div className="truncate text-sm font-medium">{account.name}</div>
          <div className="truncate font-mono-tech text-xs text-[var(--color-text-secondary)]">{account.email}</div>
        </div>
        <button
          onClick={onSignOut}
          aria-label="Disconnect account"
          title="Disconnect account"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]"
        >
          <SignOut className="h-5 w-5" aria-hidden />
        </button>
      </div>
    )}
  </aside>
);
