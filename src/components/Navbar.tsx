"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  CheckCheck,
  LogOut,
  ShieldCheck,
  X,
} from "lucide-react";
import Logo from "./Logo";
import BottomDock from "./BottomDock";
import { shouldShowDashboardBottomDock } from "@/lib/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  DEFAULT_CHARACTER_VARIANT,
  resolveCharacterOption,
  type CharacterVariant,
} from "@/lib/characters";
import type { AppNotification } from "@/types/tracker";

export interface NavbarSessionState {
  isAuthenticated: boolean;
  userName?: string | null;
  userEmail?: string | null;
  roles?: string[];
  characterVariant?: CharacterVariant;
}

interface NavbarProps {
  initialSession?: NavbarSessionState;
  initialCharacterVariant?: CharacterVariant;
}

export default function Navbar({
  initialSession,
  initialCharacterVariant,
}: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [fetchedSession, setFetchedSession] =
    useState<NavbarSessionState | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifBusy, setNotifBusy] = useState(false);
  const notifContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialSession !== undefined) {
      return;
    }

    let cancelled = false;
    async function loadSession() {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (!res.ok) {
          if (!cancelled) {
            setFetchedSession({ isAuthenticated: false });
          }
          return;
        }
        const payload = await res.json().catch(() => null);
        if (!cancelled && payload?.user) {
          setFetchedSession({
            isAuthenticated: true,
            userName: payload.user.full_name || null,
            userEmail: payload.user.email || null,
            roles: Array.isArray(payload.user.roles) ? payload.user.roles : [],
            characterVariant: payload.user.character_variant ?? undefined,
          });
        } else if (!cancelled) {
          setFetchedSession({ isAuthenticated: false });
        }
      } catch {
        if (!cancelled) {
          setFetchedSession({ isAuthenticated: false });
        }
      }
    }

    void loadSession();

    let unsubscribe: (() => void) | null = null;
    try {
      const supabase = createClient();
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event) => {
        if (event === "SIGNED_OUT") {
          if (!cancelled) {
            setFetchedSession({ isAuthenticated: false });
          }
        } else if (event === "SIGNED_IN" || event === "USER_UPDATED") {
          void loadSession();
        }
      });
      unsubscribe = () => subscription.unsubscribe();
    } catch {
      // Ignore if public Supabase client env vars are unavailable
    }

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [initialSession, pathname]);

  const session: NavbarSessionState = initialSession ??
    fetchedSession ?? { isAuthenticated: false };
  const isAuthenticated = session.isAuthenticated;
  const roles = session.roles || [];
  const isOrganizerOrAdmin =
    roles.includes("organizer") || roles.includes("admin");
  const isAdmin = roles.includes("admin");
  const displayName =
    session.userName || session.userEmail?.split("@")[0] || "Participant";

  const activeCharacter = resolveCharacterOption(
    session.characterVariant ??
      initialCharacterVariant ??
      DEFAULT_CHARACTER_VARIANT
  );

  const fetchNotificationsData = useCallback(async () => {
    try {
      const res = await fetch("/api/participant/notifications?limit=10", {
        cache: "no-store",
      });
      if (!res.ok) return null;
      const payload = await res.json().catch(() => null);
      if (!payload) return null;
      return {
        notifications: Array.isArray(payload.notifications)
          ? (payload.notifications as AppNotification[])
          : [],
        unreadCount:
          typeof payload.unreadCount === "number" ? payload.unreadCount : 0,
      };
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }
    let cancelled = false;
    void fetchNotificationsData().then((data) => {
      if (!cancelled && data) {
        setNotifications(data.notifications);
        setUnreadCount(data.unreadCount);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, pathname, fetchNotificationsData]);

  const visibleNotifications = isAuthenticated ? notifications : [];
  const visibleUnreadCount = isAuthenticated ? unreadCount : 0;

  useEffect(() => {
    if (!notifOpen) return;
    function handleOutsideClick(event: MouseEvent) {
      if (
        notifContainerRef.current &&
        !notifContainerRef.current.contains(event.target as Node)
      ) {
        setNotifOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setNotifOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [notifOpen]);

  const handleToggleNotifications = () => {
    const nextOpen = !notifOpen;
    setNotifOpen(nextOpen);
    if (nextOpen && isAuthenticated) {
      setNotifLoading(true);
      void fetchNotificationsData().then((data) => {
        if (data) {
          setNotifications(data.notifications);
          setUnreadCount(data.unreadCount);
        }
        setNotifLoading(false);
      });
    }
  };

  const handleMarkSingleRead = async (notif: AppNotification) => {
    if (!notif.is_read) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      await fetch("/api/participant/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId: notif.id }),
      }).catch(() => null);
    }
    setNotifOpen(false);
    if (notif.event_id) {
      router.push(`/participant/tracked?event=${notif.event_id}`);
    } else {
      router.push("/participant/tracked");
    }
  };

  const handleMarkAllRead = async () => {
    if (notifBusy || unreadCount === 0) return;
    setNotifBusy(true);
    try {
      const res = await fetch("/api/participant/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAll: true }),
      });
      if (res.ok) {
        setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
        setUnreadCount(0);
      }
    } finally {
      setNotifBusy(false);
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 w-full bg-[#FFFCF7]/82 backdrop-blur-xl border-b border-[#173C91]/10 transition-all duration-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16 sm:h-18">
            {/* Minimal Left: Brand Identity */}
            <div className="flex items-center">
              <Logo />
            </div>

            {/* Minimal Right: Notifications, Character Avatar (when signed in) & Auth Actions */}
            <div className="flex items-center gap-2 sm:gap-3">
              {isAuthenticated ? (
                <>
                  {isOrganizerOrAdmin && (
                    <Link
                      href="/admin/dashboard"
                      className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-[#173C91] bg-[#173C91]/8 hover:bg-[#173C91]/14 transition-colors"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Studio</span>
                    </Link>
                  )}

                  <div className="relative" ref={notifContainerRef}>
                    <button
                      type="button"
                      onClick={handleToggleNotifications}
                      aria-label="Open notifications"
                      aria-expanded={notifOpen}
                      className={`relative inline-flex items-center justify-center w-9 h-9 rounded-full border transition-colors cursor-pointer ${
                        notifOpen
                          ? "bg-[#2563EB]/12 border-[#2563EB]/30 text-[#173C91]"
                          : "bg-[#FFF1DF]/75 border-[#173C91]/12 text-[#101B3C] hover:bg-[#2563EB]/10 hover:text-[#173C91]"
                      }`}
                    >
                      <Bell className="w-4 h-4" />
                      {visibleUnreadCount > 0 && (
                        <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#2563EB] text-[#FFFCF7] text-[10px] font-bold flex items-center justify-center shadow-xs">
                          {visibleUnreadCount > 9 ? "9+" : visibleUnreadCount}
                        </span>
                      )}
                    </button>

                    {notifOpen && (
                      <div className="fixed sm:absolute right-4 sm:right-0 left-4 sm:left-auto top-18 sm:top-auto sm:mt-2.5 sm:w-96 rounded-3xl bg-[#FFFCF7]/95 backdrop-blur-2xl border border-[#173C91]/12 shadow-2xl overflow-hidden z-50 animate-fade-in">
                        <div className="px-4 py-3 bg-[#FFF1DF]/60 border-b border-[#173C91]/10 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-[#101B3C]">
                              Notifications
                            </span>
                            {visibleUnreadCount > 0 && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#2563EB]/12 text-[#173C91]">
                                {visibleUnreadCount} new
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {visibleUnreadCount > 0 && (
                              <button
                                type="button"
                                onClick={handleMarkAllRead}
                                disabled={notifBusy}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#173C91] hover:text-[#2563EB] disabled:opacity-50"
                              >
                                <CheckCheck className="w-3.5 h-3.5" />
                                <span>Mark all read</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setNotifOpen(false)}
                              aria-label="Close notifications"
                              className="p-1 rounded-full text-[#101B3C]/60 hover:bg-[#173C91]/10"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="max-h-72 overflow-y-auto divide-y divide-[#173C91]/8">
                          {notifLoading && visibleNotifications.length === 0 ? (
                            <div className="p-6 text-center text-xs text-[#4C5673]">
                              Loading notifications...
                            </div>
                          ) : visibleNotifications.length === 0 ? (
                            <div className="p-6 text-center space-y-1">
                              <p className="text-xs font-semibold text-[#101B3C]">
                                You&apos;re all caught up
                              </p>
                              <p className="text-[11px] text-[#4C5673]">
                                Schedule, venue, and deadline alerts appear here.
                              </p>
                            </div>
                          ) : (
                            visibleNotifications.map((notif) => (
                              <button
                                key={notif.id}
                                type="button"
                                onClick={() => void handleMarkSingleRead(notif)}
                                className={`w-full text-left px-4 py-3 hover:bg-[#FFF1DF]/45 transition-colors flex items-start gap-2.5 ${
                                  notif.is_read
                                    ? "opacity-75"
                                    : "bg-[#2563EB]/5"
                                }`}
                              >
                                <span
                                  className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                                    notif.is_read
                                      ? "bg-slate-300"
                                      : "bg-[#2563EB]"
                                  }`}
                                />
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <p className="text-xs font-bold text-[#101B3C] truncate">
                                    {notif.title}
                                  </p>
                                  <p className="text-[11px] text-[#4C5673] line-clamp-2">
                                    {notif.message}
                                  </p>
                                </div>
                              </button>
                            ))
                          )}
                        </div>

                        <div className="px-4 py-2.5 bg-[#FFF1DF]/60 border-t border-[#173C91]/10 flex items-center justify-between">
                          <Link
                            href="/participant/tracked"
                            onClick={() => setNotifOpen(false)}
                            className="text-xs font-bold text-[#173C91] hover:text-[#2563EB]"
                          >
                            Open Tracker & All Alerts →
                          </Link>
                        </div>
                      </div>
                    )}
                  </div>

                  <Link
                    href="/participant/profile"
                    className="inline-flex items-center gap-2 pl-1 pr-3 py-1 rounded-full bg-[#FFF1DF]/80 hover:bg-[#FFF1DF] border border-[#173C91]/12 transition-colors"
                  >
                    <span className="relative w-7 h-7 rounded-full overflow-hidden border border-[#173C91]/20 shrink-0 bg-[#FFF1DF]">
                      <Image
                        src={activeCharacter.imageSrc}
                        alt={displayName}
                        fill
                        sizes="28px"
                        className="object-cover"
                      />
                    </span>
                    <span className="hidden sm:inline max-w-[110px] truncate text-xs font-semibold text-[#101B3C]">
                      {displayName}
                    </span>
                  </Link>

                  <form action="/auth/signout" method="POST">
                    <button
                      type="submit"
                      aria-label="Sign Out"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#FFFCF7] bg-[#173C91] hover:bg-[#2563EB] rounded-full shadow-xs transition-all duration-200 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Sign Out</span>
                    </button>
                  </form>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="text-[#101B3C] hover:text-[#173C91] px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors duration-150 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#173C91]"
                  >
                    Sign In
                  </Link>
                  <Link
                    href="/signup"
                    className="inline-flex items-center justify-center px-4 sm:px-5 py-2 text-xs sm:text-sm font-semibold text-[#FFFCF7] bg-[#173C91] hover:bg-[#2563EB] rounded-full shadow-sm hover:shadow-md transition-all duration-200 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#173C91]"
                  >
                    Get Started
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      {shouldShowDashboardBottomDock(pathname, isAuthenticated) && (
        <BottomDock
          isAuthenticated={isAuthenticated}
          isOrganizerOrAdmin={isOrganizerOrAdmin}
          isAdmin={isAdmin}
          unreadCount={visibleUnreadCount}
          notifOpen={notifOpen}
          onToggleNotifications={handleToggleNotifications}
        />
      )}
    </>
  );
}
