"use client";

import { useRef, type ElementType, type ReactNode } from "react";
import { animate } from "motion/mini";
import { useReveal, useRevealEach } from "./use-reveal";

type RevealProps = {
  children: ReactNode;
  className?: string;
  /** Element to render (a list item inside a `<ul>`, for instance). */
  as?: ElementType;
  /** Delay in seconds. Use `index * 0.06` for a hand-made cascade, or prefer `Stagger`. */
  delay?: number;
  /** Distance of the slide-up, in px. */
  y?: number;
};

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Fade and slide-up when the element enters the viewport, once (SPEC013 / RF6). The server HTML is
 * complete: only under `html[data-motion="on"]` does CSS hide `[data-reveal]` until this runs, so it is
 * visible without JS and with reduced motion (where nothing moves at all).
 */
export function Reveal({ children, className, as: Tag = "div", delay = 0, y = 16 }: RevealProps) {
  const ref = useRef<HTMLElement>(null);
  useReveal(ref, (el) => {
    animate(el, { opacity: [0, 1], translate: [`0 ${y}px`, "0 0"] }, { duration: 0.55, delay, ease: EASE });
  });
  return (
    <Tag ref={ref} data-reveal="" className={className}>
      {children}
    </Tag>
  );
}

type StaggerProps = {
  children: ReactNode;
  className?: string;
  as?: ElementType;
  /** Seconds between two children. */
  interval?: number;
  y?: number;
  /** Each child waits until it enters the viewport itself: for long lists, where the rest would move unseen. */
  each?: boolean;
  /** Accessible name of the list/grid (for a `ul`/`ol` that is the main content of a region). */
  "aria-label"?: string;
};

/**
 * Staggered entrance of a list or grid: wraps the container and reveals its `StaggerItem` children one
 * after another when the container enters the viewport. Children are server components.
 */
export function Stagger({ children, className, as: Tag = "div", interval = 0.07, y = 16, each = false, "aria-label": ariaLabel }: StaggerProps) {
  const ref = useRef<HTMLElement>(null);
  const enter = (item: HTMLElement, i: number) => {
    animate(item, { opacity: [0, 1], translate: [`0 ${y}px`, "0 0"] }, { duration: 0.5, delay: Math.min(i, 12) * interval, ease: EASE });
  };
  useReveal(ref, (el) => {
    if (!each) el.querySelectorAll<HTMLElement>(":scope > [data-reveal-item]").forEach(enter);
  });
  useRevealEach(ref, each, enter);
  return (
    <Tag ref={ref} data-stagger={each ? "each" : ""} className={className} aria-label={ariaLabel}>
      {children}
    </Tag>
  );
}

/** A direct child of `Stagger`. Plain markup: it needs no JS of its own. */
export function StaggerItem({ children, className, as: Tag = "div" }: { children: ReactNode; className?: string; as?: ElementType }) {
  return (
    <Tag data-reveal-item="" className={className}>
      {children}
    </Tag>
  );
}
