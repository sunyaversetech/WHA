"use client";
// Page header plus tabs that tie the existing Catalog and Team pages together
// the way the design's Catalog and Team & roster screens do.
import React from "react";
import { usePathname } from "next/navigation";
import { PageHeader, Tabs } from "./ui";

type Link = { value: string; label: string; href: string; match?: string[] };

const SECTIONS: Record<"catalog" | "team", { title: string; sub: string; links: Link[] }> = {
  catalog: {
    title: "Catalog",
    sub: "Services, events and deals on your WHA page",
    links: [
      { value: "services", label: "Services", href: "/dashboard/services", match: ["/dashboard/inventory"] },
      { value: "events", label: "Events", href: "/dashboard/events" },
      { value: "deals", label: "Deals", href: "/dashboard/deals" },
      { value: "resources", label: "Resources", href: "/dashboard/resources" },
    ],
  },
  team: {
    title: "Team & roster",
    sub: "Who works when, and who clients can book",
    links: [
      { value: "members", label: "Team members", href: "/dashboard/employees" },
      { value: "roster", label: "Roster", href: "/dashboard/employees/schedule-shift" },
      { value: "access", label: "App access", href: "/dashboard/employees/access" },
    ],
  },
};

export function SectionHeader({ section, actions }: { section: keyof typeof SECTIONS; actions?: React.ReactNode }) {
  const pathname = usePathname();
  const s = SECTIONS[section];
  // Longest matching link wins, so /employees/access beats /employees.
  const current =
    s.links
      .flatMap((l) => [l.href, ...(l.match ?? [])].map((p) => ({ v: l.value, p })))
      .filter(({ p }) => pathname === p || pathname.startsWith(p + "/"))
      .sort((a, b) => b.p.length - a.p.length)[0]?.v ?? s.links[0].value;
  return (
    <div className="mb-5 flex flex-col gap-4">
      <PageHeader title={s.title} sub={s.sub} actions={actions} />
      <Tabs label={`${s.title} sections`} value={current} items={s.links.map((l) => ({ value: l.value, label: l.label, href: l.href }))} />
    </div>
  );
}

export function SectionPage({ section, children }: { section: keyof typeof SECTIONS; children: React.ReactNode }) {
  return (
    <>
      <SectionHeader section={section} />
      {children}
    </>
  );
}
