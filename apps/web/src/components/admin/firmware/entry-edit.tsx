import type { ComponentProps } from "react";
import { EntryEditLink } from "@/components/admin/firmware/entry-edit-link";
// The window shows `EntryForm` from a server action, and a route only knows the client components that its
// own server tree imports: without this, the answer of the action cannot be rendered there.
import "@/components/admin/firmware/entry-editor";

/** SPEC029 / D6 — "Edit this entry" of a list: a window over it, or its own page without JS. */
export function EntryEdit(props: ComponentProps<typeof EntryEditLink>) {
  return <EntryEditLink {...props} />;
}
