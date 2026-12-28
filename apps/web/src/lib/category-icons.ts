/**
 * SPEC016 / D5 — Closed list of Lucide icons a category may use. The DB stores the key (kebab-case); the
 * web translates it here, so an arbitrary string never becomes a component. Named imports only (tree-shaking).
 */
import {
  Book,
  Bug,
  Code,
  Cpu,
  Download,
  Film,
  Gamepad2,
  Globe,
  Music,
  Network,
  Package,
  Palette,
  Rocket,
  Shield,
  Star,
  Store,
  Tag,
  Terminal,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";

export type CategoryIconOption = { key: string; label: string; Icon: LucideIcon };

export const CATEGORY_ICONS: readonly CategoryIconOption[] = [
  { key: "cpu", label: "Procesador", Icon: Cpu },
  { key: "bug", label: "Bicho (exploits)", Icon: Bug },
  { key: "package", label: "Paquete", Icon: Package },
  { key: "gamepad-2", label: "Mando", Icon: Gamepad2 },
  { key: "rocket", label: "Cohete", Icon: Rocket },
  { key: "palette", label: "Paleta", Icon: Palette },
  { key: "network", label: "Red", Icon: Network },
  { key: "terminal", label: "Terminal", Icon: Terminal },
  { key: "store", label: "Tienda", Icon: Store },
  { key: "wrench", label: "Llave inglesa", Icon: Wrench },
  { key: "download", label: "Descarga", Icon: Download },
  { key: "globe", label: "Globo", Icon: Globe },
  { key: "shield", label: "Escudo", Icon: Shield },
  { key: "music", label: "Música", Icon: Music },
  { key: "film", label: "Película", Icon: Film },
  { key: "book", label: "Libro", Icon: Book },
  { key: "code", label: "Código", Icon: Code },
  { key: "zap", label: "Rayo", Icon: Zap },
  { key: "star", label: "Estrella", Icon: Star },
];

/** Icon of a key that is not in the list (unknown or removed). */
export const GENERIC_CATEGORY_ICON: LucideIcon = Tag;

const BY_KEY = new Map(CATEGORY_ICONS.map((o) => [o.key, o.Icon]));

export function isCategoryIconKey(key: string): boolean {
  return BY_KEY.has(key);
}

/** Icon of a key; unknown → the generic one. */
export function categoryIcon(key: string | null | undefined): LucideIcon {
  return (key ? BY_KEY.get(key) : undefined) ?? GENERIC_CATEGORY_ICON;
}
