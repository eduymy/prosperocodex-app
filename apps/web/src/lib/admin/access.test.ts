import { describe, expect, it } from "vitest";
import { decideAdminRoute, safeNext } from "./access";

describe("safeNext", () => {
  it.each([
    [null, "/admin"],
    ["/admin/repos?estado=ignored", "/admin/repos?estado=ignored"],
    ["/admin/login", "/admin"],
    ["https://evil.example/admin", "/admin"],
    ["//evil.example/admin", "/admin"],
    ["/administrador/../../x", "/admin"],
    ["/admin\\..\\x", "/admin"],
    ["/", "/admin"],
    ["/alertas", "/admin"],
  ])("%j → %j", (next, expected) => {
    expect(safeNext(next)).toBe(expected);
  });
});

describe("decideAdminRoute", () => {
  it("ignores non-admin paths", () => {
    expect(decideAdminRoute("/", "", false)).toEqual({ action: "next" });
  });

  it("sends anonymous users to the login with next", () => {
    expect(decideAdminRoute("/admin/ajustes/ranking", "?x=1", false)).toEqual({
      action: "redirect",
      location: "/admin/login?next=%2Fadmin%2Fajustes%2Franking%3Fx%3D1",
    });
  });

  it("lets anonymous users see the login", () => {
    expect(decideAdminRoute("/admin/login", "", false)).toEqual({ action: "next" });
  });

  it("sends signed-in users from the login to next (only /admin)", () => {
    expect(decideAdminRoute("/admin/login", "?next=%2Fadmin%2Factividad", true)).toEqual({
      action: "redirect",
      location: "/admin/actividad",
    });
    expect(decideAdminRoute("/admin/login", "?next=https%3A%2F%2Fevil.example", true)).toEqual({
      action: "redirect",
      location: "/admin",
    });
  });

  it("lets signed-in users through (admin check happens in the page and the database)", () => {
    expect(decideAdminRoute("/admin", "", true)).toEqual({ action: "next" });
  });
});
