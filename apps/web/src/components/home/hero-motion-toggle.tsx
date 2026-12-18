"use client";

import { Pause, Play } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * Pause button of the hero background (WCAG 2.2.2): an icon button in the top-right corner of the hero
 * (`absolute`, the hero is `relative`) with an accessible name and `aria-pressed`. It only shows when the animation runs
 * (`html[data-motion="on"]`: JS on and no reduced motion), so without JS or with reduced motion there is
 * no dead control. The animation itself is CSS: the hero pauses it with `:has([aria-pressed="true"])`.
 */
export function HeroMotionToggle() {
  const [paused, setPaused] = useState(false);
  const Icon = paused ? Play : Pause;
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      aria-pressed={paused}
      aria-label="Pausar animación del fondo"
      title={paused ? "Animación del fondo en pausa" : "Pausar animación del fondo"}
      onClick={() => setPaused((p) => !p)}
      className="absolute right-3 top-3 hidden bg-card/80 [html[data-motion=on]_&]:inline-flex"
    >
      <Icon aria-hidden />
    </Button>
  );
}
