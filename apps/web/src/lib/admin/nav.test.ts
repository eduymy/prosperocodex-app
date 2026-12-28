import { describe, expect, it } from "vitest";
import { isSectionActive, SECTIONS } from "./nav";

describe("isSectionActive", () => {
  const active = (pathname: string) => SECTIONS.filter(([href]) => isSectionActive(href, pathname)).map(([, name]) => name);

  it.each([
    ["/admin", ["Inicio"]],
    ["/admin/revisar/candidatos", ["Inicio"]],
    ["/admin/repos", ["Repos"]],
    ["/admin/firmware", ["Firmware"]],
    ["/admin/ajustes", ["Ajustes"]],
    ["/admin/ajustes/firmware", ["Ajustes"]],
    ["/admin/actividad", ["Actividad"]],
    ["/admin/repositorios", []],
  ])("%s → %j", (pathname, expected) => {
    expect(active(pathname)).toEqual(expected);
  });
});
