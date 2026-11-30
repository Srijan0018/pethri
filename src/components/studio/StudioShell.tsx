"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Bell,
  Calendar,
  ChevronLeft,
  ChevronRight,
  FileCheck2,
  FilePlus2,
  Flag,
  History,
  Image as ImageIcon,
  Inbox,
  LayoutDashboard,
  Lock,
  Menu,
  MessageSquare,
  Newspaper,
  Settings,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";
import { PethriLogo } from "@/components/PethriLogo";
import { useStudioCapabilities } from "@/lib/studio-api";
import type { StudioCapability } from "@/lib/studio-permissions";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  capability?: StudioCapability;
  anyOf?: StudioCapability[];
  section: "desk" | "intake" | "governance";
}

const STUDIO_NAV_ITEMS: NavItem[] = [
  {
    label: "Overview",
    href: "/studio",
    icon: LayoutDashboard,
    section: "desk",
  },
  {
    label: "News",
    href: "/studio/news",
    icon: Newspaper,
    section: "desk",
  },
  {
    label: "Create News",
    href: "/studio/create",
    icon: FilePlus2,
    capability: "create",
    section: "desk",
  },
  {
    label: "Editorial Review",
    href: "/studio/review",
    icon: FileCheck2,
    anyOf: ["verify_source", "publish", "review_tips", "edit_all"],
    section: "desk",
  },
  {
    label: "News Tips",
    href: "/studio/tips",
    icon: Inbox,
    capability: "review_tips",
    section: "intake",
  },
  {
    label: "Events",
    href: "/studio/events",
    icon: Calendar,
    capability: "manage_events",
    section: "intake",
  },
  {
    label: "Civic Reports",
    href: "/studio/reports",
    icon: Flag,
    anyOf: ["review_tips", "moderate"],
    section: "intake",
  },
  {
    label: "Media Library",
    href: "/studio/media",
    icon: ImageIcon,
    anyOf: ["upload_media", "create"],
    section: "intake",
  },
  {
    label: "Staff & Permissions",
    href: "/studio/staff",
    icon: Users,
    capability: "manage_staff",
    section: "governance",
  },
  {
    label: "Comments & Moderation",
    href: "/studio/moderation",
    icon: MessageSquare,
    capability: "moderate",
    section: "governance",
  },
  {
    label: "Analytics",
    href: "/studio/analytics",
    icon: BarChart3,
    capability: "view_analytics",
    section: "governance",
  },
  {
    label: "Audit Logs",
    href: "/studio/audit",
    icon: History,
    capability: "view_audit",
    section: "governance",
  },
  {
    label: "Settings",
    href: "/studio/settings",
    icon: Settings,
    anyOf: ["manage_settings", "manage_broadcast"],
    section: "governance",
  },
];

export function StudioShell({
  children,
  requiredCapability,
  requiredAnyOf,
}: {
  children: React.ReactNode;
  requiredCapability?: StudioCapability;
  requiredAnyOf?: StudioCapability[];
}) {
  const pathname = usePathname();
  const {
    authLoading,
    currentUser,
    isAuthenticated,
    isStaff,
    roleTitle,
    can,
    notifications,
    unreadCount,
    markNotificationsRead,
  } = useStudioCapabilities();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const visibleNavItems = useMemo(() => {
    return STUDIO_NAV_ITEMS.filter((item) => {
      if (item.capability) return can(item.capability);
      if (item.anyOf) return item.anyOf.some((cap) => can(cap));
      return isStaff;
    });
  }, [can, isStaff]);

  const hasRouteAccess = useMemo(() => {
    if (!isStaff) return false;
    if (requiredCapability) return can(requiredCapability);
    if (requiredAnyOf) return requiredAnyOf.some((cap) => can(cap));
    return true;
  }, [isStaff, requiredCapability, requiredAnyOf, can]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F4F6FA] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#123B78] border-t-transparent" />
          <p className="font-mono text-xs uppercase tracking-widest text-[#667085]">
            Verifying Pethri Studio session…
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-[#F4F6FA] flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-[#E8EDF5] bg-white p-8 shadow-sm text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#EAF4EF] text-[#123B78]">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="font-editorial text-3xl text-[#17243A]">
            Pethri Newsroom Studio
          </h1>
          <p className="mt-2 text-sm text-[#667085]">
            Sign in with your accredited Supabase newsroom account to enter
            the editorial command desk.
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <Link
              href="/account"
              className="rounded-xl bg-[#123B78] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0E2F60]"
            >
              Sign In to Studio
            </Link>
            <Link
              href="/"
              className="rounded-xl border border-[#E8EDF5] bg-white px-5 py-2.5 text-sm font-medium text-[#17243A] hover:bg-[#F4F6FA]"
            >
              Return to Public Edition
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!isStaff) {
    return (
      <div className="min-h-screen bg-[#F4F6FA] flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-[#F2C2C5] bg-white p-8 shadow-sm text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#FFF5F5] text-[#E3131B]">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <h1 className="font-editorial text-3xl text-[#17243A]">
            {currentUser.isSuspended
              ? "Account Suspended"
              : "Editorial Access Required"}
          </h1>
          <p className="mt-2 text-sm text-[#667085]">
            {currentUser.isSuspended
              ? "Your Pethri editorial access is currently suspended. Contact a Website Manager."
              : `Your signed-in account (${currentUser.fullName}) is a Public Citizen profile and cannot open private newsroom Studio tools.`}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              href="/"
              className="rounded-xl bg-[#17243A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-black"
            >
              Back to Public Feed
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const renderNavSection = (
    section: NavItem["section"],
    heading: string
  ) => {
    const items = visibleNavItems.filter((item) => item.section === section);
    if (items.length === 0) return null;
    return (
      <div key={section} className="mb-4">
        {!collapsed ? (
          <p className="mb-1.5 px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#667085]">
            {heading}
          </p>
        ) : null}
        <nav className="space-y-0.5">
          {items.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/studio"
                ? pathname === "/studio"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                title={collapsed ? item.label : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition",
                  active
                    ? "bg-[#123B78] text-white shadow-xs"
                    : "text-[#17243A] hover:bg-[#F4F6FA] hover:text-[#17243A]",
                  collapsed && "justify-center px-2"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed ? <span className="truncate">{item.label}</span> : null}
              </Link>
            );
          })}
        </nav>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-[#17243A] flex">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={cn(
          "hidden lg:flex flex-col border-r border-[#E8EDF5] bg-white transition-all duration-200 shrink-0 sticky top-0 h-screen",
          collapsed ? "w-[74px]" : "w-[264px]"
        )}
      >
        <div className="flex items-center justify-between border-b border-[#E8EDF5] px-4 py-4">
          {!collapsed ? (
            <Link href="/studio" className="flex items-center gap-2.5 min-w-0">
              <PethriLogo showWordmark={false} size="sm" />
              <div className="min-w-0">
                <p className="font-display text-sm font-bold tracking-tight text-[#17243A] truncate">
                  Pethri Studio
                </p>
                <p className="font-mono text-[10px] uppercase tracking-wider text-[#123B78] truncate">
                  {roleTitle}
                </p>
              </div>
            </Link>
          ) : (
            <Link href="/studio" className="mx-auto">
              <PethriLogo showWordmark={false} size="sm" />
            </Link>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className={cn(
              "rounded-lg p-1.5 text-[#667085] hover:bg-[#F4F6FA]",
              collapsed && "hidden"
            )}
            aria-label="Collapse Studio sidebar"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>

        {collapsed ? (
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="mx-auto mt-2 rounded-lg p-1.5 text-[#667085] hover:bg-[#F4F6FA]"
            aria-label="Expand Studio sidebar"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        ) : null}

        <div className="flex-1 overflow-y-auto px-3 py-4">
          {renderNavSection("desk", "Newsroom")}
          {renderNavSection("intake", "Intake & Field")}
          {renderNavSection("governance", "Governance")}
        </div>

        <div className="border-t border-[#E8EDF5] p-3">
          {!collapsed ? (
            <div className="mb-2.5 rounded-xl bg-[#F4F6FA] border border-[#E8EDF5] px-3 py-2">
              <p className="text-xs font-semibold text-[#17243A] truncate">
                {currentUser.fullName}
              </p>
              <p className="font-mono text-[10px] text-[#667085] truncate">
                @{currentUser.username} · {roleTitle}
              </p>
            </div>
          ) : null}
          <Link
            href="/"
            className={cn(
              "flex items-center gap-2 rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs font-medium text-[#17243A] hover:bg-[#F4F6FA]",
              collapsed && "justify-center px-2"
            )}
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
            {!collapsed ? <span>Public Website</span> : null}
          </Link>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-[272px] flex-col bg-white border-r border-[#E8EDF5] h-full">
            <div className="flex items-center justify-between border-b border-[#E8EDF5] px-4 py-4">
              <div className="flex items-center gap-2.5">
                <PethriLogo showWordmark={false} size="sm" />
                <div>
                  <p className="font-display text-sm font-bold text-[#17243A]">
                    Pethri Studio
                  </p>
                  <p className="font-mono text-[10px] uppercase text-[#123B78]">
                    {roleTitle}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-[#667085] hover:bg-[#F4F6FA]"
                aria-label="Close Studio menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-4">
              {renderNavSection("desk", "Newsroom")}
              {renderNavSection("intake", "Intake & Field")}
              {renderNavSection("governance", "Governance")}
            </div>
            <div className="border-t border-[#E8EDF5] p-3">
              <Link
                href="/"
                className="flex items-center gap-2 rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs font-medium text-[#17243A]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Return to Public Website
              </Link>
            </div>
          </aside>
        </div>
      ) : null}

      {/* Main Editorial Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#E8EDF5] bg-white/95 px-4 py-3 backdrop-blur-sm sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-[#E8EDF5] p-2 text-[#17243A] lg:hidden"
              aria-label="Open Studio navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs text-[#667085]">
              <Activity className="h-3.5 w-3.5 text-[#123B78]" />
              <span>Karavali Hyperlocal Newsroom</span>
              <span className="text-[#E8EDF5]">•</span>
              <span className="font-mono text-[11px] uppercase tracking-wider text-[#17243A]">
                {roleTitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {can("create") ? (
              <Link
                href="/studio/create"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#123B78] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0E2F60]"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                <span>New Story</span>
              </Link>
            ) : null}

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  if (!notifOpen && unreadCount > 0) {
                    void markNotificationsRead();
                  }
                }}
                className="relative rounded-xl border border-[#E8EDF5] bg-white p-2 text-[#17243A] hover:bg-[#F4F6FA]"
                aria-label="Newsroom notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 ? (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#E3131B] px-1 font-mono text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                ) : null}
              </button>

              {notifOpen ? (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-[#E8EDF5] bg-white p-3 shadow-lg z-40">
                  <div className="mb-2 flex items-center justify-between border-b border-[#E8EDF5] pb-2">
                    <span className="text-xs font-semibold text-[#17243A]">
                      Desk Notifications
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-[#667085] hover:text-[#17243A]"
                    >
                      Close
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="py-4 text-center text-xs text-[#667085]">
                      No desk notifications right now.
                    </p>
                  ) : (
                    <div className="max-h-72 space-y-2 overflow-y-auto">
                      {notifications.slice(0, 8).map((n) => (
                        <Link
                          key={n.id}
                          href={n.href || "/studio"}
                          onClick={() => setNotifOpen(false)}
                          className="block rounded-xl border border-[#E8EDF5] bg-[#F4F6FA] p-2.5 hover:border-[#123B78]"
                        >
                          <p className="text-xs font-semibold text-[#17243A]">
                            {n.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#667085] line-clamp-2">
                            {n.message}
                          </p>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {hasRouteAccess ? (
            children
          ) : (
            <div className="mx-auto max-w-lg rounded-2xl border border-[#F2C2C5] bg-white p-8 text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#FFF5F5] text-[#E3131B]">
                <Lock className="h-5 w-5" />
              </div>
              <h2 className="font-editorial text-2xl text-[#17243A]">
                Module Restricted
              </h2>
              <p className="mt-2 text-sm text-[#667085]">
                Your current Studio role ({roleTitle}) does not include permission
                for this desk module. Ask a Website Manager if your assignment
                requires access.
              </p>
              <Link
                href="/studio"
                className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[#123B78] px-4 py-2 text-xs font-semibold text-white"
              >
                Return to Overview
              </Link>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
