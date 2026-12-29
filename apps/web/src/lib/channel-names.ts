import type { AppliedFilter } from "./search";

/** SPEC009 / RF10 — Credit to the author of each video: channel names and links (pure). */

/** Name of each channel by its id (`UC…`). */
export type ChannelNames = Readonly<Record<string, string>>;

export type ChannelNameRow = { channel_id: string; name: string | null };

/** Every channel counts, enabled or not: a disabled one still made its videos. */
export function toChannelNames(rows: ChannelNameRow[]): ChannelNames {
  const names: Record<string, string> = {};
  for (const row of rows) {
    const name = row.name?.trim();
    if (name) names[row.channel_id] = name;
  }
  return names;
}

export const channelUrl = (id: string) => `https://www.youtube.com/channel/${encodeURIComponent(id)}`;

/** The channel filter shows the name, never the id; without a name, a neutral text. */
export function nameChannelFilters(applied: AppliedFilter[], names: ChannelNames): AppliedFilter[] {
  return applied.map((f) =>
    f.type === "canal" ? { ...f, label: names[f.value] ? `Canal: ${names[f.value]}` : "Canal seleccionado" } : f,
  );
}

export type ChannelCredit = {
  id: string;
  url: string;
  /** Visible text of the link to the channel. */
  name: string;
  /** Text of the link that narrows the search to this channel. */
  onlyLabel: string;
};

/** Channel of a card, from whichever of its fragments carries it; null when none does. */
export function channelCredit(
  fragments: readonly { channel_id: string | null; channel_name: string | null }[],
): ChannelCredit | null {
  const found = fragments.find((f) => f.channel_id);
  if (!found?.channel_id) return null;
  const { channel_id: id, channel_name: name } = found;
  return {
    id,
    url: channelUrl(id),
    name: name ?? "ver en YouTube",
    onlyLabel: name ? `Solo ${name}` : "Solo este canal",
  };
}
