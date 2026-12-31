"use client";
// The register on its own page (/pos/:id), for team members who can't open
// the business dashboard. They stay signed in as themselves.
import Link from "next/link";
import { PosBizContext } from "./api";
import PosPage from "./PosPage";

export function StaffRegister({ businessId, name }: { businessId: string; name: string }) {
  return (
    <PosBizContext.Provider value={businessId}>
      <div className="min-h-screen bg-wha-page font-sans text-wha-navy">
        <header className="flex min-h-[60px] items-center gap-4 border-b border-[#E8EDF5] bg-white px-4 py-2.5 sm:px-7">
          <span className="min-w-0 flex-1 truncate font-display text-lg font-bold">{name}</span>
          <Link href="/dashboard/businesses" className="shrink-0 text-sm font-semibold text-wha-navy underline-offset-4 hover:underline">
            Leave register
          </Link>
        </header>
        <main className="px-4 py-6 sm:px-7">
          <PosPage selling />
        </main>
      </div>
    </PosBizContext.Provider>
  );
}
