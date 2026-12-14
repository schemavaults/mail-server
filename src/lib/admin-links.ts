"use client";

import {
  BookTemplate,
  Bot,
  ChartColumnStacked,
  Globe,
  Home,
  KeyRound,
  LayoutDashboard,
  Palette,
  ScrollText,
  Send,
  Server,
  Settings,
  ShieldAlert,
  type LucideIcon,
} from "lucide-react";

export interface AdminLink {
  href: string;
  label: string;
  icon: LucideIcon;
}

export const ADMIN_LINKS: readonly AdminLink[] = [
  {
    href: "/",
    label: "View public homepage",
    icon: Home,
  },
  {
    href: "/admin",
    label: "View admin dashboard",
    icon: LayoutDashboard,
  },
  {
    href: "/admin/all_mailing_lists",
    label: "View all mailing lists (including non-public)",
    icon: ShieldAlert,
  },
  {
    href: "/admin/templates",
    label: "View mail templates",
    icon: BookTemplate,
  },
  {
    href: "/admin/send-email",
    label: "Send an email",
    icon: Send,
  },
  {
    href: "/admin/email-send-log",
    label: "View email send log",
    icon: ScrollText,
  },
  {
    href: "/admin/email-traffic",
    label: "View email traffic by transport",
    icon: ChartColumnStacked,
  },
  {
    href: "/admin/keys",
    label: "Manage API keys",
    icon: KeyRound,
  },
  {
    href: "/admin/mcp",
    label: "Connect an AI agent (MCP)",
    icon: Bot,
  },
  {
    href: "/admin/cors",
    label: "Manage allowed CORS origins",
    icon: Globe,
  },
  {
    href: "/admin/transports",
    label: "View mail transports",
    icon: Server,
  },
  {
    href: "/admin/branding",
    label: "Customize branding (logo & favicon)",
    icon: Palette,
  },
  {
    href: "/admin/settings",
    label: "Deployment settings (time zone)",
    icon: Settings,
  },
];

export default ADMIN_LINKS;
