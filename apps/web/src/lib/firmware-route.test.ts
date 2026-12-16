import { describe, expect, it } from "vitest";
import { decideFirmwareRoute } from "./firmware-route";

describe("decideFirmwareRoute", () => {
  it("lets canonical versions through", () => {
    expect(decideFirmwareRoute("/firmware/13.60")).toEqual({ action: "next" });
    expect(decideFirmwareRoute("/firmware/4.03")).toEqual({ action: "next" });
  });

  it("redirects to the canonical version", () => {
    expect(decideFirmwareRoute("/firmware/13.6")).toEqual({ action: "redirect", location: "/firmware/13.60" });
    expect(decideFirmwareRoute("/firmware/v4.03")).toEqual({ action: "redirect", location: "/firmware/4.03" });
    expect(decideFirmwareRoute("/firmware/14")).toEqual({ action: "redirect", location: "/firmware/14.00" });
  });

  it("answers not found for anything else", () => {
    expect(decideFirmwareRoute("/firmware/abc")).toEqual({ action: "not_found" });
    expect(decideFirmwareRoute("/firmware/13.600")).toEqual({ action: "not_found" });
    expect(decideFirmwareRoute("/firmware/%E0%A4%A")).toEqual({ action: "not_found" });
  });

  it("ignores other paths", () => {
    expect(decideFirmwareRoute("/")).toEqual({ action: "next" });
  });
});
