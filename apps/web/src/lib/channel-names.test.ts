import { describe, expect, it } from "vitest";
import { channelCredit, nameChannelFilters, toChannelNames } from "./channel-names";

const ID = "UC1234567890abcdefghijkl";

describe("channel names (SPEC009 / RF10)", () => {
  it("maps ids to names and leaves out blank ones", () => {
    expect(toChannelNames([{ channel_id: ID, name: " Modded Warfare " }, { channel_id: "UCx", name: " " }])).toEqual({
      [ID]: "Modded Warfare",
    });
  });

  it("names the channel chip and never shows the id", () => {
    const applied = [
      { type: "repo" as const, value: "o/r", label: "Repo: o/r" },
      { type: "canal" as const, value: ID, label: `Canal: ${ID}` },
    ];
    expect(nameChannelFilters(applied, { [ID]: "Modded Warfare" }).map((f) => f.label)).toEqual([
      "Repo: o/r",
      "Canal: Modded Warfare",
    ]);
    expect(nameChannelFilters(applied, {})[1]).toEqual({ type: "canal", value: ID, label: "Canal seleccionado" });
  });

  it("credits the channel of a card with its name and link", () => {
    const fragments = [
      { channel_id: null, channel_name: null },
      { channel_id: ID, channel_name: "Modded Warfare" },
    ];
    expect(channelCredit(fragments)).toEqual({
      id: ID,
      url: `https://www.youtube.com/channel/${ID}`,
      name: "Modded Warfare",
      onlyLabel: "Solo Modded Warfare",
    });
  });

  it("uses a neutral text for an unknown channel", () => {
    const credit = channelCredit([{ channel_id: ID, channel_name: null }]);
    expect(credit).toMatchObject({ name: "ver en YouTube", onlyLabel: "Solo este canal" });
    expect(channelCredit([{ channel_id: null, channel_name: null }])).toBeNull();
  });
});
