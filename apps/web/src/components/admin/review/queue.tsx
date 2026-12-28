import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReactNode } from "react";
import type { Draft } from "@/lib/admin/form-draft";
import type { QueueSlug, UndoKind } from "@/lib/admin/review";

/**
 * SPEC020 / RF3 — What a queue gives to the review screen. Each queue lives in its own file under
 * `queues/`; the screen draws the frame (heading, "Quedan N", "Saltar", notice, summary).
 */

/** What an item needs for its forms: send `returnTo` as the hidden field `return_to`. */
export type ReviewContext = { queue: QueueSlug; returnTo: string;
  /** What was typed and rejected, only while the page shows that error. */
  draft?: Draft | null;
};

/** Classes of the decision buttons (D1): big, and as wide as the screen on a phone. */
export const DECISION = "h-11 w-full px-5 sm:w-auto sm:min-w-36";

export type ReviewEntry = { key: string; title: string; render: (ctx: ReviewContext) => ReactNode };

/** Server action of a "Deshacer" form: it gets the fields of `undoFields` and `return_to`. */
export type UndoAction = (form: FormData) => Promise<void>;

export type ReviewQueue = {
  slug: QueueSlug;
  /** Name in the heading and in the "next queue" link. */
  title: string;
  /** Pending items, ordered. Throws on a database error. */
  load: (supabase: SupabaseClient) => Promise<ReviewEntry[]>;
  /** Undo actions of the decisions of this queue; without one for a kind, no "Deshacer" button. */
  undo?: Partial<Record<UndoKind, UndoAction>>;
};

type Definition<T> = {
  slug: QueueSlug;
  title: string;
  /** Pending rows, ordered. Throws on a database error. */
  items: (supabase: SupabaseClient) => Promise<T[]>;
  /** Stable key of a row: it travels in the URL. */
  keyOf: (item: T) => string;
  /** Plain-text heading of the item (third-party text is never turned into links). */
  titleOf: (item: T) => string;
  /** Body of the item: information and decision forms. May be async (server component). */
  Item: (props: { item: T; ctx: ReviewContext }) => ReactNode | Promise<ReactNode>;
  undo?: ReviewQueue["undo"];
};

export function defineQueue<T>({ slug, title, items, keyOf, titleOf, Item, undo }: Definition<T>): ReviewQueue & { items: Definition<T>["items"] } {
  return {
    slug,
    title,
    undo,
    items,
    load: async (supabase) =>
      (await items(supabase)).map((item) => ({ key: keyOf(item), title: titleOf(item), render: (ctx) => <Item item={item} ctx={ctx} /> })),
  };
}
