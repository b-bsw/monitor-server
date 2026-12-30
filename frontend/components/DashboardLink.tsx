"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { navigateDashboard } from "@/hooks/useMonitorNavigation";

export function DashboardLink({
  href,
  ...props
}: Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & {
  href: string;
}) {
  return (
    <Link
      {...props}
      href={href}
      prefetch={false}
      onNavigate={(event) => {
        if (navigateDashboard(href)) event.preventDefault();
      }}
    />
  );
}
