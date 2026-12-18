import { ViewTransition, type ReactNode } from "react";
import { FocusMain } from "@/components/focus-main";

/**
 * Page transition (SPEC013 / D4). A template remounts on every navigation, so React sees the old page
 * exit and the new one enter and runs the View Transitions API with the `page-exit` / `page-enter`
 * classes (see `globals.css`). `default="none"` keeps Suspense reveals and refreshes from animating.
 * Browsers without support just swap the page. With reduced motion the CSS turns it into a short fade.
 * `FocusMain` moves the focus to the content after each client navigation (WCAG 2.4.3).
 */
export default function PublicTemplate({ children }: { children: ReactNode }) {
  return (
    <>
      <FocusMain />
      <ViewTransition enter="page-enter" exit="page-exit" default="none">
        {children}
      </ViewTransition>
    </>
  );
}
