/**
 * SPEC033 / D3, D5 — Closed lists of the icons and tones an alert type may use. The DB stores the key; the
 * web translates it here, so an arbitrary string never becomes a component or a class. Named imports only
 * (tree-shaking).
 */
import {
  AlertTriangle,
  Bell,
  BookOpen,
  Bug,
  Cpu,
  Download,
  Gamepad2,
  Globe,
  Newspaper,
  Package,
  PlayCircle,
  Rocket,
  Shield,
  Sparkles,
  Star,
  Tag,
  Terminal,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { StatusTone } from "./status";

export type AlertTypeIconOption = { key: string; label: string; Icon: LucideIcon };

export const ALERT_TYPE_ICONS: readonly AlertTypeIconOption[] = [
  { key: "bell", label: "Campana", Icon: Bell },
  { key: "triangle-alert", label: "Aviso", Icon: AlertTriangle },
  { key: "cpu", label: "Procesador", Icon: Cpu },
  { key: "wrench", label: "Llave inglesa", Icon: Wrench },
  { key: "book-open", label: "Libro abierto", Icon: BookOpen },
  { key: "gamepad-2", label: "Mando", Icon: Gamepad2 },
  { key: "globe", label: "Globo", Icon: Globe },
  { key: "bug", label: "Bicho (exploits)", Icon: Bug },
  { key: "sparkles", label: "Destellos", Icon: Sparkles },
  { key: "tag", label: "Etiqueta", Icon: Tag },
  { key: "circle-play", label: "Vídeo", Icon: PlayCircle },
  { key: "newspaper", label: "Periódico", Icon: Newspaper },
  { key: "package", label: "Paquete", Icon: Package },
  { key: "download", label: "Descarga", Icon: Download },
  { key: "rocket", label: "Cohete", Icon: Rocket },
  { key: "shield", label: "Escudo", Icon: Shield },
  { key: "terminal", label: "Terminal", Icon: Terminal },
  { key: "zap", label: "Rayo", Icon: Zap },
  { key: "star", label: "Estrella", Icon: Star },
];

/** Icon of a key that is not in the list (unknown or removed). */
export const GENERIC_ALERT_ICON: LucideIcon = Bell;

const BY_KEY = new Map(ALERT_TYPE_ICONS.map((o) => [o.key, o.Icon]));

export const isAlertTypeIcon = (key: string): boolean => BY_KEY.has(key);

/** Icon of a key; unknown → the generic one. */
export const alertTypeIcon = (key: string | null | undefined): LucideIcon =>
  (key ? BY_KEY.get(key) : undefined) ?? GENERIC_ALERT_ICON;

/** The same four of the CHECK of `alert_types.tone`. */
export const ALERT_TONES: readonly { key: StatusTone; label: string }[] = [
  { key: "neutral", label: "Neutro" },
  { key: "success", label: "Verde" },
  { key: "warning", label: "Ámbar" },
  { key: "danger", label: "Rojo" },
];

export const isAlertTone = (key: string): key is StatusTone => ALERT_TONES.some((t) => t.key === key);

/** Tone of a key; unknown → neutral. */
export const alertTone = (key: string | null | undefined): StatusTone => (key && isAlertTone(key) ? key : "neutral");
