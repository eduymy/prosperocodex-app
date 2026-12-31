import { youtubeThumbnail, youtubeVideoId } from "./alerts-layout";
import type { RepoCategory } from "./categories";

/**
 * What a generated cover is themed after: a category slug (hue and icon come from `repo_categories`,
 * SPEC016) or, with `alert: true`, an alert type (its icon comes from `alert_types.icon`, SPEC033). The two namespaces overlap
 * (`exploit` is both), so the caller says which one it is.
 */
export type CoverKind = string;

/**
 * Hue (oklch, degrees) of the generated cover of the built-in alert types. Decoration only: the database keeps
 * no hue, so the types created in the panel use the generic one. Lightness and chroma are tokens in globals.css.
 */
export const ALERT_COVER_HUE: Readonly<Record<string, number>> = {
  exploit: 25,
  warning: 25,
  firmware: 255,
  patch: 75,
  dns: 205,
  new_app: 150,
  release: 110,
  video: 340,
};

/** Hue of a cover with no data of its own (unknown slug or type, or categories unavailable). */
export const GENERIC_COVER_HUE = 250;

/** Hue of a cover: alert type (`alert`) → `ALERT_COVER_HUE`; category → its `hue`; anything else → generic. */
export function coverHue(kind: CoverKind, categories: Map<string, RepoCategory> | null, alert = false): number {
  if (alert) return Object.hasOwn(ALERT_COVER_HUE, kind) ? ALERT_COVER_HUE[kind] : GENERIC_COVER_HUE;
  return categories?.get(kind)?.hue ?? GENERIC_COVER_HUE;
}

export type ImageLevel = "video" | "icon" | "social";
type Dimensions = { width: number; height: number };

/** Result of the cascade: a remote image (with its fixed size, to avoid layout shift) or a generated cover. */
export type AppImageInfo =
  | ({ kind: ImageLevel; src: string } & Dimensions)
  | { kind: "generated"; category: CoverKind; alert: boolean; name: string };

export type AppImageInput = {
  /** Name shown on the generated cover. */
  name: string;
  category: CoverKind;
  /** `category` is an alert type, not a category slug. */
  alert?: boolean;
  /** Icon key of the alert type (`alert_types.icon`), for the generated cover. */
  icon?: string | null;
  /** Link of the item (video watch URL, repo URL…). */
  url?: string | null;
  /** Public icon of a catalog app (`catalog_apps.image_url`). */
  imageUrl?: string | null;
  /** `owner/repo`, when the item already carries it (the ranking's `full_name`). */
  repo?: string | null;
};

export const VIDEO_SIZE: Dimensions = { width: 320, height: 180 };
export const ICON_SIZE: Dimensions = { width: 128, height: 128 };
/** GitHub social preview cards are 1200x600. */
export const SOCIAL_SIZE: Dimensions = { width: 1200, height: 600 };

const ICON_PREFIX = "https://raw.githubusercontent.com/";
const REPO_PART = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9_])?$/;
const NOT_OWNERS = new Set(["orgs", "topics", "sponsors", "marketplace", "settings", "features", "about", "search", "users"]);

/** `https` icon on `raw.githubusercontent.com` only (the database CHECK is repeated here on purpose). */
export function isAllowedIconUrl(value: string | null | undefined): value is string {
  if (!value || !value.startsWith(ICON_PREFIX)) return false;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && u.hostname === "raw.githubusercontent.com" && u.pathname.length > 1;
  } catch {
    return false;
  }
}

/** `owner/repo` from a `github.com` URL (extra path is ignored); null for anything else. */
export function githubRepoFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.hostname.replace(/^www\./, "") !== "github.com") return null;
  const [owner, repo] = u.pathname.split("/").filter(Boolean);
  return owner && repo ? normalizeRepo(`${owner}/${repo.replace(/\.git$/, "")}`) : null;
}

/** Valid `owner/repo` or null. */
export function normalizeRepo(value: string | null | undefined): string | null {
  if (!value) return null;
  const [owner, repo, ...rest] = value.split("/");
  if (!owner || !repo || rest.length > 0) return null;
  if (NOT_OWNERS.has(owner.toLowerCase()) || !REPO_PART.test(owner) || !REPO_PART.test(repo.replace(/\.git$/, ""))) return null;
  return `${owner}/${repo}`;
}

/**
 * GitHub social preview of a repo. The `1` is an arbitrary cache key: the host answers 200 for any value
 * (checked 18-12-2026), so the URL does not prove the repo exists; it is a generic card in that case.
 */
export const githubSocialImage = (repo: string) => `https://opengraph.githubassets.com/1/${repo}`;

/** The cascade (SPEC013 / D3): video thumbnail → catalog icon → GitHub social image → generated cover. */
export function resolveAppImage(input: AppImageInput): AppImageInfo {
  const videoId = input.url ? youtubeVideoId(input.url) : null;
  if (videoId) return { kind: "video", src: youtubeThumbnail(videoId), ...VIDEO_SIZE };
  if (isAllowedIconUrl(input.imageUrl)) return { kind: "icon", src: input.imageUrl, ...ICON_SIZE };
  const repo = normalizeRepo(input.repo) ?? githubRepoFromUrl(input.url);
  if (repo) return { kind: "social", src: githubSocialImage(repo), ...SOCIAL_SIZE };
  return { kind: "generated", category: input.category, alert: input.alert ?? false, name: input.name };
}

/** CSS `aspect-ratio` of an image level, as `width / height`. */
export const aspectOf = (size: Dimensions) => `${size.width} / ${size.height}`;
