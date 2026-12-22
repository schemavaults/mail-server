"use client";

import {
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Separator,
} from "@schemavaults/ui";
import { BrandWordmark } from "@/components/BrandWordmark";
import { useAdmin, useCurrentUser } from "@schemavaults/auth-react-provider";
import { useCoreWebAppUrl } from "@/contexts/CoreWebAppUrlContext";
import { ADMIN_LINKS } from "@/lib/admin-links";
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  CircleUserRound,
  LogOut,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { PropsWithChildren, ReactElement, ReactNode } from "react";

export type NavProps = PropsWithChildren<{
  title: ReactNode;
  backHref?: string;
}>;

export function Nav({ title, backHref, children }: NavProps): ReactElement {
  const coreWebAppUrl = useCoreWebAppUrl();
  const user = useCurrentUser();
  const admin = useAdmin();
  const headerFontSizeClassName: string = "text-xl md:text-2xl";

  return (
    <>
      <header
        className={cn(
          // Below md the header is two rows, so nothing is wider than a
          // phone: the brand (and back link) on top, then the page title,
          // the page's actions and the account menu. From md up it is one row.
          "flex flex-wrap items-center gap-2",
          "md:h-24 md:flex-nowrap md:gap-4",
          "p-2 md:p-4",
          "shadow-md",
        )}
      >
        <div className="flex min-w-0 basis-full items-center gap-2 md:basis-auto md:shrink-0 md:gap-4">
          {backHref && (
            <Link
              href={backHref}
              className="shrink-0 text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-5 w-5" />
              <span className="sr-only">Go back</span>
            </Link>
          )}

          <a
            href={coreWebAppUrl}
            className="flex min-w-0 items-center gap-2 md:gap-3"
          >
            <Image
              // Empty alt: the logo sits beside the wordmark, which already
              // names the brand (and the link's destination).
              src="/api/branding/logo"
              alt=""
              width={32}
              height={32}
              unoptimized
              // Sized to the wordmark's line height (text-xl / md:text-2xl),
              // so the logo doesn't make the header any taller.
              className="h-7 w-7 shrink-0 object-contain md:h-8 md:w-8"
            />
            <h1 className={cn(headerFontSizeClassName, "min-w-0 truncate")}>
              <BrandWordmark />
            </h1>
          </a>
        </div>

        <Separator
          decorative
          orientation="vertical"
          className="hidden h-14 md:block"
        />
        <h2
          className={cn(
            headerFontSizeClassName,
            "flex min-w-0 flex-1 items-center gap-2 text-foreground",
            // Long titles (e.g. a mailing list's name) wrap rather than
            // widen the page.
            "[overflow-wrap:anywhere]",
          )}
        >
          {title}
        </h2>

        <div className="ml-auto flex shrink-0 items-center gap-2 md:gap-4">
          {children}
          {user && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  // Just an icon below lg; the email is in the menu.
                  aria-label={`Account menu for ${user.email}`}
                  className="flex items-center gap-2 px-2 lg:max-w-xs lg:px-4"
                >
                  <CircleUserRound
                    className="h-5 w-5 shrink-0 lg:hidden"
                    aria-hidden
                  />
                  <span className="hidden truncate lg:block">
                    {user.email}
                  </span>
                  <ChevronDown className="h-4 w-4 shrink-0" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="max-w-[calc(100vw-1rem)]"
              >
                <DropdownMenuLabel className="font-normal">
                  <div className="flex flex-col gap-1">
                    <span className="text-xs text-muted-foreground">
                      Signed in as
                    </span>
                    <span className="text-sm [overflow-wrap:anywhere]">
                      {user.email}
                    </span>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {admin && (
                  <>
                    {ADMIN_LINKS.map(({ href, label, icon: Icon }) => (
                      <DropdownMenuItem key={href} asChild>
                        <Link
                          href={href}
                          className="flex items-center gap-2 cursor-pointer"
                        >
                          <Icon className="h-4 w-4" />
                          {label}
                        </Link>
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuSeparator />
                  </>
                )}
                <DropdownMenuItem asChild>
                  <Link
                    href="/docs"
                    title="API Documentation"
                    className="flex items-center gap-2 cursor-pointer"
                  >
                    <BookOpen className="h-4 w-4" />
                    API Docs
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link
                    href="/auth/logout"
                    className="flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    Log out
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </header>
      <Separator decorative orientation="horizontal" className="w-full" />
    </>
  );
}

export default Nav;
