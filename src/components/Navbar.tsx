"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  BookmarkCheck,
  Calendar,
  CheckCheck,
  LayoutDashboard,
  LogOut,
  Menu,
  PlusCircle,
  ShieldCheck,
  Ticket,
  User,
  X,
} from "lucide-react";
import Logo from "./Logo";
import { createClient } from "@/lib/supabase/client";
import type { AppNotification } from "@/types/tracker";

export interface NavbarSessionState {
  isAuthenticated: boolean;
  userName?: string | null;
  userEmail?: string | null;
  roles?: string[];
}

interface NavbarProps {
  initialSession?: NavbarSessionState;
}

export default function Navbar({ initialSession }: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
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

  const isExplore = pathname === "/explore";
  const isDashboard = pathname === "/participant/dashboard";
  const isMyRegistrations = pathname === "/participant/my-registrations";
  const isTracked = pathname === "/participant/tracked";
  const isSubmitEvent = pathname === "/participant/submit-event";
  const isProfile = pathname === "/participant/profile";
  const isOversight = pathname === "/admin/oversight";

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
    <header className="sticky top-0 z-50 w-full bg-white/95 backdrop-blur-md border-b border-purple-50 shadow-xs transition-all duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-18">
          {/* Left: Brand Logo */}
          <div className="flex items-center">
            <Logo />
          </div>

          {/* Center: Navigation Links (Desktop) */}
          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center space-x-4 lg:space-x-5"
          >
            {isAuthenticated ? (
              <>
                <Link
                  href="/participant/dashboard"
                  className={`inline-flex items-center gap-1.5 text-sm font-semibold transition-colors duration-150 py-1 ${
                    isDashboard
                      ? "text-[#7543DF]"
                      : "text-[#242136] hover:text-[#7543DF]"
                  }`}
                >
                  <LayoutDashboard className="w-4 h-4 text-[#7543DF]" />
                  <span>Dashboard</span>
                </Link>
                <Link
                  href="/explore"
                  className={`inline-flex items-center gap-1.5 text-sm font-semibold transition-colors duration-150 py-1 ${
                    isExplore
                      ? "text-[#7543DF]"
                      : "text-[#242136] hover:text-[#7543DF]"
                  }`}
                >
                  <Calendar className="w-4 h-4 text-[#7543DF]" />
                  <span>Explore Events</span>
                </Link>
                <Link
                  href="/participant/my-registrations"
                  className={`inline-flex items-center gap-1.5 text-sm font-semibold transition-colors duration-150 py-1 ${
                    isMyRegistrations
                      ? "text-[#7543DF]"
                      : "text-[#64607D] hover:text-[#7543DF]"
                  }`}
                >
                  <Ticket className="w-4 h-4 text-[#7543DF]" />
                  <span>My Registrations</span>
                </Link>
                <Link
                  href="/participant/tracked"
                  className={`inline-flex items-center gap-1.5 text-sm font-semibold transition-colors duration-150 py-1 ${
                    isTracked
                      ? "text-blue-600"
                      : "text-[#64607D] hover:text-blue-600"
                  }`}
                >
                  <BookmarkCheck className="w-4 h-4 text-blue-600" />
                  <span>Tracker AI</span>
                </Link>
                <Link
                  href="/participant/submit-event"
                  className={`inline-flex items-center gap-1.5 text-sm font-semibold transition-colors duration-150 py-1 ${
                    isSubmitEvent
                      ? "text-[#7543DF]"
                      : "text-[#64607D] hover:text-[#7543DF]"
                  }`}
                >
                  <PlusCircle className="w-4 h-4 text-[#7543DF]" />
                  <span>Submit Event</span>
                </Link>
                {isOrganizerOrAdmin && (
                  <Link
                    href="/admin/dashboard"
                    className="inline-flex items-center gap-1.5 text-[#302063] hover:text-[#7543DF] text-sm font-semibold transition-colors duration-150 py-1"
                  >
                    <ShieldCheck className="w-4 h-4 text-[#7543DF]" />
                    <span>Organizer Studio</span>
                  </Link>
                )}
                {isAdmin && (
                  <Link
                    href="/admin/oversight"
                    className={`inline-flex items-center gap-1.5 text-sm font-semibold transition-colors duration-150 py-1 ${
                      isOversight
                        ? "text-[#7543DF]"
                        : "text-[#302063] hover:text-[#7543DF]"
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4 text-[#7543DF]" />
                    <span>Admin Oversight</span>
                  </Link>
                )}
              </>
            ) : (
              <>
                <Link
                  href="/"
                  className="text-[#242136] hover:text-[#7543DF] text-sm font-semibold transition-colors duration-150 py-1"
                >
                  Home
                </Link>
                <Link
                  href="/#about"
                  className="text-[#64607D] hover:text-[#7543DF] text-sm font-semibold transition-colors duration-150 py-1"
                >
                  About
                </Link>
              </>
            )}
          </nav>

          {/* Right: Auth Action Buttons (Desktop) */}
          <div className="hidden md:flex items-center space-x-3">
            {isAuthenticated ? (
              <>
                <div className="relative" ref={notifContainerRef}>
                  <button
                    type="button"
                    onClick={() => {
                      const nextOpen = !notifOpen;
                      setNotifOpen(nextOpen);
                      if (nextOpen) {
                        setNotifLoading(true);
                        void fetchNotificationsData().then((data) => {
                          if (data) {
                            setNotifications(data.notifications);
                            setUnreadCount(data.unreadCount);
                          }
                          setNotifLoading(false);
                        });
                      }
                    }}
                    aria-label="Open notifications"
                    aria-expanded={notifOpen}
                    className={`relative inline-flex items-center justify-center w-9 h-9 rounded-full border transition-colors ${
                      notifOpen
                        ? "bg-blue-50 border-blue-200 text-blue-600"
                        : "bg-[#FAF8FE] border-purple-100 text-[#242136] hover:bg-blue-50 hover:text-blue-600"
                    }`}
                  >
                    <Bell className="w-4 h-4" />
                    {visibleUnreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center shadow-xs">
                        {visibleUnreadCount > 9 ? "9+" : visibleUnreadCount}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div className="absolute right-0 mt-2.5 w-80 sm:w-96 rounded-2xl bg-white/95 backdrop-blur-md border border-purple-100 shadow-2xl overflow-hidden z-50 animate-fade-in">
                      <div className="px-4 py-3 bg-[#FAF8FE] border-b border-purple-100 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-[#302063]">
                            Notifications
                          </span>
                          {visibleUnreadCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-700">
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
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700 disabled:opacity-50"
                            >
                              <CheckCheck className="w-3.5 h-3.5" />
                              <span>Mark all read</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="max-h-80 overflow-y-auto divide-y divide-purple-50">
                        {notifLoading && visibleNotifications.length === 0 ? (
                          <div className="p-6 text-center text-xs text-[#64607D]">
                            Loading notifications...
                          </div>
                        ) : visibleNotifications.length === 0 ? (
                          <div className="p-6 text-center space-y-1">
                            <p className="text-xs font-semibold text-[#242136]">
                              You&apos;re all caught up
                            </p>
                            <p className="text-[11px] text-[#64607D]">
                              Schedule, venue, and deadline updates for tracked events appear here.
                            </p>
                          </div>
                        ) : (
                          visibleNotifications.map((notif) => (
                            <button
                              key={notif.id}
                              type="button"
                              onClick={() => void handleMarkSingleRead(notif)}
                              className={`w-full text-left px-4 py-3 hover:bg-[#FAF8FE] transition-colors flex items-start gap-2.5 ${
                                notif.is_read ? "opacity-75" : "bg-blue-50/35"
                              }`}
                            >
                              <span
                                className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                                  notif.is_read ? "bg-slate-300" : "bg-blue-600"
                                }`}
                              />
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <p className="text-xs font-bold text-[#242136] truncate">
                                  {notif.title}
                                </p>
                                <p className="text-[11px] text-[#64607D] line-clamp-2">
                                  {notif.message}
                                </p>
                              </div>
                            </button>
                          ))
                        )}
                      </div>

                      <div className="px-4 py-2.5 bg-[#FAF8FE] border-t border-purple-100 flex items-center justify-between">
                        <Link
                          href="/participant/tracked"
                          onClick={() => setNotifOpen(false)}
                          className="text-xs font-bold text-[#7543DF] hover:text-[#6332C9]"
                        >
                          Open Tracker & All Alerts →
                        </Link>
                      </div>
                    </div>
                  )}
                </div>

                <Link
                  href="/participant/profile"
                  className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold border rounded-full transition-colors ${
                    isProfile
                      ? "text-[#7543DF] bg-[#F4F0FF] border-[#7543DF]/40 shadow-xs"
                      : "text-[#242136] hover:text-[#7543DF] bg-[#FAF8FE] hover:bg-[#F4F0FF] border-purple-100"
                  }`}
                >
                  <User className="w-4 h-4 text-[#7543DF]" />
                  <span className="max-w-[140px] truncate">{displayName}</span>
                </Link>

                <form action="/auth/signout" method="POST">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#7543DF] hover:bg-[#6332C9] rounded-full shadow-xs transition-all duration-200 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </form>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="text-[#242136] hover:text-[#7543DF] px-3.5 py-2 text-sm font-semibold transition-colors duration-150 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7543DF]"
                >
                  Log In
                </Link>
                <Link
                  href="/signup"
                  className="inline-flex items-center justify-center px-5 py-2 text-sm font-semibold text-white bg-[#7543DF] hover:bg-[#6332C9] rounded-full shadow-sm hover:shadow-md transition-all duration-200 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#7543DF]"
                >
                  Sign Up
                </Link>
              </>
            )}
          </div>

          {/* Mobile Menu Hamburger Button */}
          <div className="flex items-center gap-2 md:hidden">
            {isAuthenticated && (
              <Link
                href="/participant/tracked"
                aria-label="Open Tracker and Notifications"
                className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg text-[#242136] hover:text-blue-600 hover:bg-blue-50 transition-colors"
              >
                <Bell className="w-5 h-5" />
                {visibleUnreadCount > 0 && (
                  <span className="absolute top-0.5 right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {visibleUnreadCount > 9 ? "9+" : visibleUnreadCount}
                  </span>
                )}
              </Link>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-lg text-[#242136] hover:text-[#7543DF] hover:bg-[#F4F0FF] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7543DF] transition-colors"
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            >
              {mobileMenuOpen ? (
                <X className="w-6 h-6" />
              ) : (
                <Menu className="w-6 h-6" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Menu Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-purple-50 bg-white px-4 pt-3 pb-6 space-y-4 shadow-lg animate-fade-in">
          {isAuthenticated ? (
            <>
              <div className="px-3 py-2 rounded-xl bg-[#FAF8FE] border border-purple-100">
                <p className="text-sm font-bold text-[#242136] truncate">
                  {displayName}
                </p>
                {session.userEmail && (
                  <p className="text-xs text-[#64607D] truncate">
                    {session.userEmail}
                  </p>
                )}
              </div>

              <nav className="flex flex-col space-y-1.5">
                <Link
                  href="/participant/dashboard"
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition-colors ${
                    isDashboard
                      ? "bg-[#F4F0FF] text-[#7543DF]"
                      : "text-[#242136] hover:bg-[#F4F0FF] hover:text-[#7543DF]"
                  }`}
                >
                  <LayoutDashboard className="w-4 h-4 text-[#7543DF]" />
                  <span>Dashboard</span>
                </Link>
                <Link
                  href="/explore"
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition-colors ${
                    isExplore
                      ? "bg-[#F4F0FF] text-[#7543DF]"
                      : "text-[#242136] hover:bg-[#F4F0FF] hover:text-[#7543DF]"
                  }`}
                >
                  <Calendar className="w-4 h-4 text-[#7543DF]" />
                  <span>Explore Events</span>
                </Link>
                <Link
                  href="/participant/my-registrations"
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition-colors ${
                    isMyRegistrations
                      ? "bg-[#F4F0FF] text-[#7543DF]"
                      : "text-[#64607D] hover:bg-[#F4F0FF] hover:text-[#7543DF]"
                  }`}
                >
                  <Ticket className="w-4 h-4 text-[#7543DF]" />
                  <span>My Registrations</span>
                </Link>
                <Link
                  href="/participant/tracked"
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition-colors ${
                    isTracked
                      ? "bg-blue-50 text-blue-700"
                      : "text-[#64607D] hover:bg-blue-50 hover:text-blue-700"
                  }`}
                >
                  <BookmarkCheck className="w-4 h-4 text-blue-600" />
                  <span>Tracker AI</span>
                  {visibleUnreadCount > 0 && (
                    <span className="ml-auto px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-600 text-white">
                      {visibleUnreadCount}
                    </span>
                  )}
                </Link>
                <Link
                  href="/participant/submit-event"
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition-colors ${
                    isSubmitEvent
                      ? "bg-[#F4F0FF] text-[#7543DF]"
                      : "text-[#64607D] hover:bg-[#F4F0FF] hover:text-[#7543DF]"
                  }`}
                >
                  <PlusCircle className="w-4 h-4 text-[#7543DF]" />
                  <span>Submit Event</span>
                </Link>
                {isOrganizerOrAdmin && (
                  <Link
                    href="/admin/dashboard"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold text-[#302063] hover:bg-[#F4F0FF] transition-colors"
                  >
                    <ShieldCheck className="w-4 h-4 text-[#7543DF]" />
                    <span>Organizer Studio</span>
                  </Link>
                )}
                {isAdmin && (
                  <Link
                    href="/admin/oversight"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition-colors ${
                      isOversight
                        ? "bg-[#F4F0FF] text-[#7543DF]"
                        : "text-[#302063] hover:bg-[#F4F0FF]"
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4 text-[#7543DF]" />
                    <span>Admin Oversight</span>
                  </Link>
                )}
                <Link
                  href="/participant/profile"
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition-colors ${
                    isProfile
                      ? "bg-[#F4F0FF] text-[#7543DF]"
                      : "text-[#242136] hover:bg-[#F4F0FF] hover:text-[#7543DF]"
                  }`}
                >
                  <User className="w-4 h-4 text-[#7543DF] shrink-0" />
                  <span>Profile</span>
                </Link>
              </nav>

              <div className="pt-3 border-t border-gray-100">
                <form action="/auth/signout" method="POST">
                  <button
                    type="submit"
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#7543DF] hover:bg-[#6332C9] rounded-lg shadow-sm transition-all cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Sign Out</span>
                  </button>
                </form>
              </div>
            </>
          ) : (
            <>
              <nav className="flex flex-col space-y-2">
                <Link
                  href="/"
                  onClick={() => setMobileMenuOpen(false)}
                  className="px-3 py-2 rounded-lg text-base font-semibold text-[#242136] hover:bg-[#F4F0FF] hover:text-[#7543DF] transition-colors"
                >
                  Home
                </Link>
                <Link
                  href="/#about"
                  onClick={() => setMobileMenuOpen(false)}
                  className="px-3 py-2 rounded-lg text-base font-semibold text-[#64607D] hover:bg-[#F4F0FF] hover:text-[#7543DF] transition-colors"
                >
                  About
                </Link>
              </nav>

              <div className="pt-3 border-t border-gray-100 flex flex-col space-y-2.5">
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full text-center px-4 py-2.5 text-sm font-semibold text-[#242136] hover:text-[#7543DF] rounded-lg border border-gray-200 hover:border-[#7543DF] transition-all"
                >
                  Log In
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full text-center px-4 py-2.5 text-sm font-semibold text-white bg-[#7543DF] hover:bg-[#6332C9] rounded-lg shadow-sm transition-all"
                >
                  Sign Up
                </Link>
              </div>
            </>
          )}
        </div>
      )}
    </header>
  );
}
