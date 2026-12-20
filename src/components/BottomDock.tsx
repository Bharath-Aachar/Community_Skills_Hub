"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { shouldShowDashboardBottomDock } from "@/lib/navigation";
import {
  BarChart3,
  Bell,
  BookmarkCheck,
  CalendarDays,
  Compass,
  Home,
  Inbox,
  LayoutDashboard,
  User,
} from "lucide-react";

export type DockMode = "participant" | "admin";

interface BottomDockProps {
  isAuthenticated: boolean;
  isOrganizerOrAdmin: boolean;
  isAdmin: boolean;
  unreadCount: number;
  notifOpen: boolean;
  onToggleNotifications: () => void;
}

export default function BottomDock({
  isAuthenticated,
  isOrganizerOrAdmin,
  isAdmin,
  unreadCount,
  notifOpen,
  onToggleNotifications,
}: BottomDockProps) {
  const pathname = usePathname();
  if (!shouldShowDashboardBottomDock(pathname, isAuthenticated)) {
    return null;
  }

  const isAdminRoute = pathname.startsWith("/admin") && pathname !== "/admin/login";
  const dockMode: DockMode =
    isAuthenticated && isOrganizerOrAdmin && isAdminRoute
      ? "admin"
      : "participant";

  const participantItems = [
    {
      key: "home",
      label: "Home",
      href: "/",
      icon: Home,
      isActive: pathname === "/",
    },
    {
      key: "explore",
      label: "Explore",
      href: "/explore",
      icon: Compass,
      isActive: pathname === "/explore" || pathname.startsWith("/explore/"),
    },
    {
      key: "tracked",
      label: "Tracked",
      href: "/participant/tracked",
      icon: BookmarkCheck,
      isActive: pathname.startsWith("/participant/tracked"),
    },
    {
      key: "notifications",
      label: "Notifications",
      href: "/participant/tracked",
      icon: Bell,
      isNotificationTrigger: true,
      isActive: notifOpen,
    },
    {
      key: "profile",
      label: "Profile",
      href: "/participant/profile",
      icon: User,
      isActive: pathname.startsWith("/participant/profile"),
    },
  ] as const;

  const adminItems = [
    {
      key: "admin-home",
      label: "Home",
      href: "/admin/dashboard",
      icon: LayoutDashboard,
      isActive: pathname === "/admin/dashboard",
    },
    {
      key: "admin-events",
      label: "Events",
      href: "/admin/dashboard#my-events",
      icon: CalendarDays,
      isActive: pathname.startsWith("/admin/events") || pathname === "/admin/create-event",
    },
    {
      key: "admin-submissions",
      label: "Submissions",
      href: isAdmin ? "/admin/oversight" : "/admin/events/create",
      icon: Inbox,
      isActive: pathname.startsWith("/admin/oversight"),
    },
    {
      key: "admin-analytics",
      label: "Analytics",
      href: "/admin/dashboard#analytics",
      icon: BarChart3,
      isActive: false,
    },
    {
      key: "admin-profile",
      label: "Profile",
      href: "/participant/profile",
      icon: User,
      isActive: pathname.startsWith("/participant/profile"),
    },
  ] as const;

  const items = dockMode === "admin" ? adminItems : participantItems;

  return (
    <nav
      aria-label={
        dockMode === "admin" ? "Admin Navigation Dock" : "Participant Navigation Dock"
      }
      className="fixed bottom-3 inset-x-3 md:inset-x-auto md:bottom-5 md:left-1/2 md:-translate-x-1/2 z-50 pb-[env(safe-area-inset-bottom)] pointer-events-none"
    >
      <div className="pointer-events-auto mx-auto max-w-md md:max-w-none flex items-center justify-between md:justify-center gap-1 sm:gap-1.5 rounded-full bg-[#FFFCF7]/82 backdrop-blur-2xl border border-white/85 px-2 py-1.5 sm:px-2.5 sm:py-2 shadow-[0_18px_48px_-10px_rgba(16,27,60,0.2),0_0_0_1px_rgba(23,60,145,0.08)]">
        {items.map((item) => {
          const Icon = item.icon;
          const activeClass =
            "bg-[#173C91] text-[#FFFCF7] shadow-md shadow-[#173C91]/25 scale-[1.02]";
          const inactiveClass =
            "text-[#101B3C]/72 hover:text-[#173C91] hover:bg-[#173C91]/8";

          if ("isNotificationTrigger" in item && item.isNotificationTrigger && isAuthenticated) {
            return (
              <button
                key={item.key}
                type="button"
                onClick={onToggleNotifications}
                aria-expanded={notifOpen}
                aria-label="Toggle Notifications"
                className={`relative flex-1 md:flex-initial inline-flex flex-col md:flex-row items-center justify-center gap-0.5 md:gap-2 px-2.5 py-1.5 md:px-4 md:py-2 rounded-full text-[10px] md:text-xs font-semibold transition-all duration-200 ease-out cursor-pointer ${
                  item.isActive ? activeClass : inactiveClass
                }`}
              >
                <span className="relative inline-flex items-center justify-center">
                  <Icon className="w-4 h-4 shrink-0" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#2563EB] text-[#FFFCF7] text-[9px] font-bold flex items-center justify-center ring-2 ring-[#FFFCF7]">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  )}
                </span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          }

          return (
            <Link
              key={item.key}
              href={item.href}
              className={`relative flex-1 md:flex-initial inline-flex flex-col md:flex-row items-center justify-center gap-0.5 md:gap-2 px-2.5 py-1.5 md:px-4 md:py-2 rounded-full text-[10px] md:text-xs font-semibold transition-all duration-200 ease-out ${
                item.isActive ? activeClass : inactiveClass
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}

        {isAuthenticated && isOrganizerOrAdmin && (
          <Link
            href={dockMode === "admin" ? "/" : "/admin/dashboard"}
            aria-label={
              dockMode === "admin"
                ? "Switch to Participant View"
                : "Switch to Admin Studio"
            }
            className="hidden sm:inline-flex items-center gap-1.5 ml-1 pl-3 pr-3 py-2 rounded-full text-xs font-semibold bg-[#737B45]/12 text-[#737B45] hover:bg-[#737B45] hover:text-[#FFFCF7] border border-[#737B45]/20 transition-all duration-200"
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>{dockMode === "admin" ? "Participant" : "Studio"}</span>
          </Link>
        )}
      </div>
    </nav>
  );
}
