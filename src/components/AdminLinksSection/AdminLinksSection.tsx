"use client";

import { cn, Button } from "@schemavaults/ui";
import type { ReactElement } from "react";
import Link from "next/link";
import { LogOut } from "lucide-react";
import ADMIN_LINKS from "@/lib/admin-links";

export interface AdminLinksSectionProps {
  renderLocation: "homepage" | "admin_dashboard";
}

export default function AdminLinksSection({
  renderLocation,
}: AdminLinksSectionProps): ReactElement {
  const linkButtonClassname: string = cn(
    "flex flex-row flex-nowrap gap-2 items-center justify-start",
    // Labels wrap (with the button growing to fit) instead of overflowing
    // a phone's width.
    "h-auto min-h-10 whitespace-normal text-left",
  );

  const currentHref = renderLocation === "homepage" ? "/" : "/admin";
  const links = ADMIN_LINKS.filter((link) => link.href !== currentHref);

  return (
    <section
      className={cn(
        "w-full",
        // Phones: one full-width button per row. From md up: centered rows.
        "flex flex-col md:flex-row md:flex-wrap",
        "items-stretch md:items-center md:justify-center",
        "gap-3 md:gap-4",
        "my-4",
        "px-4 md:px-8 lg:px-16 xl:px-24",
      )}
    >
      {links.map(({ href, label, icon: Icon }) => (
        <Button key={href} asChild className={linkButtonClassname}>
          <Link href={href}>
            <Icon className="h-4 w-4 shrink-0" />
            {label}
          </Link>
        </Button>
      ))}
      <Button asChild className={linkButtonClassname}>
        <Link href="/auth/logout">
          <LogOut className="h-4 w-4 shrink-0" />
          Log out
        </Link>
      </Button>
    </section>
  );
}
