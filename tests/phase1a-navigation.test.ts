import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shouldShowDashboardBottomDock } from "../src/lib/navigation";

describe("Navigation Visibility — Bottom Dock Route & Auth Rules", () => {
  it("hides dashboard bottom dock on public welcome and auth pages when logged out", () => {
    for (const path of [
      "/",
      "/login",
      "/signup",
      "/about",
      "/participant",
      "/admin/login",
      "/forgot-password",
      "/reset-password",
    ]) {
      assert.equal(
        shouldShowDashboardBottomDock(path, false),
        false,
        `Expected bottom dock hidden for logged-out visitor on ${path}`
      );
    }
  });

  it("hides dashboard bottom dock on the public welcome page even if authenticated", () => {
    assert.equal(shouldShowDashboardBottomDock("/", true), false);
    assert.equal(shouldShowDashboardBottomDock("/login", true), false);
    assert.equal(shouldShowDashboardBottomDock("/signup", true), false);
  });

  it("never shows bottom dock on portal routes if user is unauthenticated", () => {
    for (const path of [
      "/explore",
      "/participant/dashboard",
      "/participant/tracked",
      "/participant/profile",
      "/admin/dashboard",
      "/admin/oversight",
    ]) {
      assert.equal(shouldShowDashboardBottomDock(path, false), false);
    }
  });

  it("shows bottom dock for authenticated participants on participant portal routes", () => {
    for (const path of [
      "/explore",
      "/participant/dashboard",
      "/participant/my-registrations",
      "/participant/tracked",
      "/participant/submit-event",
      "/participant/profile",
    ]) {
      assert.equal(
        shouldShowDashboardBottomDock(path, true),
        true,
        `Expected participant bottom dock visible on ${path}`
      );
    }
  });

  it("shows bottom dock for authenticated admins and organizers on admin portal routes", () => {
    for (const path of [
      "/admin/dashboard",
      "/admin/oversight",
      "/admin/create-event",
      "/admin/events/create",
      "/admin/events/123/edit",
      "/admin/events/123/registrations",
    ]) {
      assert.equal(
        shouldShowDashboardBottomDock(path, true),
        true,
        `Expected admin bottom dock visible on ${path}`
      );
    }
  });
});
