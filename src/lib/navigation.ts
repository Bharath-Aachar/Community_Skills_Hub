/**
 * Determines whether the floating Apple-style dashboard bottom dock should render.
 * Public and authentication routes (including `/`, `/login`, `/signup`) must never
 * display the dashboard bottom dock or reserve space for it.
 */
export function shouldShowDashboardBottomDock(
  pathname: string,
  isAuthenticated: boolean
): boolean {
  if (!isAuthenticated) {
    return false;
  }

  if (
    pathname === "/" ||
    pathname === "/about" ||
    pathname === "/login" ||
    pathname === "/signup" ||
    pathname === "/participant" ||
    pathname === "/admin/login" ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password"
  ) {
    return false;
  }

  return (
    pathname === "/explore" ||
    pathname.startsWith("/explore/") ||
    pathname.startsWith("/participant/") ||
    (pathname.startsWith("/admin/") && pathname !== "/admin/login")
  );
}
