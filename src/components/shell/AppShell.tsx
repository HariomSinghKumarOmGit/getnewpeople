"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  Bot,
  Calendar,
  CalendarClock,
  Compass,
  Kanban,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  PhoneCall,
  Plug,
  Send,
  Settings,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { cn, Badge } from "@/components/ui/primitives";
import type { SessionUser } from "@/types/agencyos";

export const SIDEBAR_NAV = [
  {
    group: "Core Funnel",
    items: [
      { label: "Overview", href: "/", icon: LayoutDashboard },
      { label: "Lead Discovery", href: "/discovery", icon: Compass },
      { label: "All Leads", href: "/leads", icon: Users },
      { label: "AI Research", href: "/research", icon: Bot },
      { label: "Outreach Campaigns", href: "/outreach", icon: Send },
    ],
  },
  {
    group: "Engagement & Booking",
    items: [
      { label: "Conversations", href: "/conversations", icon: MessageSquare },
      { label: "Qualification", href: "/qualification", icon: PhoneCall },
      { label: "Call Scheduler", href: "/scheduler", icon: CalendarClock },
      { label: "Calendar", href: "/calendar", icon: Calendar },
      { label: "Sales Pipeline", href: "/pipeline", icon: Kanban },
    ],
  },
  {
    group: "Operations",
    items: [
      { label: "Analytics", href: "/analytics", icon: BarChart3 },
      { label: "Automations", href: "/automations", icon: Activity },
      { label: "Integrations", href: "/integrations", icon: Plug },
      { label: "Settings", href: "/settings", icon: Settings },
    ],
  },
] as const;

export function AppShell({
  user,
  orgName,
  primaryMarket,
  demoCount,
  children,
}: {
  user: SessionUser;
  orgName: string;
  primaryMarket: string;
  demoCount: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  async function handleLogout() {
    await fetch("/api/auth/session", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const sidebarContent = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#232836] px-4">
        <Link href="/" className="flex items-center gap-2.5" onClick={() => setMobileOpen(false)}>
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600/20 text-blue-400 ring-1 ring-blue-500/30">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold tracking-tight text-[#F3F5F8]">AgencyOS</div>
            <div className="max-w-[140px] truncate text-[11px] text-[#64748B]">{orgName}</div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
          className="flex h-10 w-10 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-[#171B24] lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Primary sidebar">
        {SIDEBAR_NAV.map((section) => (
          <div key={section.group}>
            <div className="mb-1.5 px-2.5 text-xs font-medium text-[#64748B]">
              {section.group}
            </div>
            <ul className="space-y-0.5">
              {section.items.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "flex min-h-[38px] items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors duration-150",
                        active
                          ? "bg-blue-600/15 text-blue-300 ring-1 ring-blue-500/25"
                          : "text-[#94A3B8] hover:bg-[#171B24] hover:text-[#F3F5F8]"
                      )}
                    >
                      <Icon
                        className={cn(
                          "h-4 w-4 shrink-0",
                          active ? "text-blue-400" : "text-[#64748B]"
                        )}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-[#232836] bg-[#0E1016] p-3">
        <div className="mb-2 flex items-center justify-between rounded-lg bg-[#12151C] px-3 py-2">
          <div className="min-w-0">
            <div className="truncate text-xs font-medium text-[#F3F5F8]">{user.fullName}</div>
            <div className="truncate text-[11px] text-[#64748B]">{user.email}</div>
          </div>
          <Badge variant="neutral" className="shrink-0">
            {user.role}
          </Badge>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex min-h-[36px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#232836] bg-[#12151C] px-3 py-1.5 text-xs font-medium text-[#94A3B8] transition-colors hover:bg-[#171B24] hover:text-[#F3F5F8]"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#0B0D11] text-[#F3F5F8]">
      {/* Desktop rail */}
      <aside className="hidden w-60 shrink-0 border-r border-[#232836] bg-[#0E1016] lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex h-dvh w-64 flex-col overflow-hidden border-r border-[#232836] bg-[#0E1016]">
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[#232836] bg-[#0B0D11]/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#232836] bg-[#12151C] text-[#94A3B8] hover:text-white lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-xs text-[#94A3B8]">
              <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
              <span className="hidden truncate md:inline">
                Discover → Research → Outreach → Qualify → Schedule → Close
              </span>
              <span className="truncate font-medium text-[#F3F5F8] md:hidden">
                AgencyOS
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Badge variant="accent" className="hidden sm:inline-flex">
              Primary: {primaryMarket} + Global
            </Badge>
            {demoCount > 0 ? (
              <Link href="/settings">
                <Badge variant="amber">Demo ({demoCount})</Badge>
              </Link>
            ) : (
              <Badge variant="emerald">Live workspace</Badge>
            )}
          </div>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 overflow-x-hidden px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}
