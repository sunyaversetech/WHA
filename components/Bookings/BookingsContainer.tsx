"use client";

import { useSearchParams, useRouter, usePathname } from "next/navigation";
import BookingWizard from "./BookingWizard";
import BookingList from "./BookingList";
import { Calendar, ClipboardList } from "lucide-react";

type TabType = "book" | "list";

export default function BookingsContainer() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  // Determine active tab directly from query parameters to avoid state duplication
  const urlTab = searchParams.get("tab") as TabType | null;
  const businessId = searchParams.get("business_id");

  const activeTab: TabType = (urlTab === "book" || urlTab === "list")
    ? urlTab
    : (businessId ? "book" : "list");

  const handleTabChange = (tab: TabType) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", tab);
    router.replace(`${pathname}?${params.toString()}`);
  };

  return (
    <main className="s26-pg min-h-screen bg-wha-page pb-20 pt-6 text-wha-navy">
      <div className="max-w-4xl mx-auto px-4">
        
        {/* Tab Controls */}
        <div className="flex justify-center mb-8">
          <div className="flex gap-1.5 rounded-[30px] border border-[#E8EDF5] bg-white p-1.5">
            <button
              type="button"
              onClick={() => handleTabChange("list")}
              aria-pressed={activeTab === "list"}
              className={`s26-lift flex h-10 items-center gap-2 rounded-full px-5 text-sm font-bold ${
                activeTab === "list"
                  ? "bg-wha-navy text-white"
                  : "bg-transparent text-wha-navy hover:bg-wha-ice"
              }`}
            >
              <ClipboardList className="w-4 h-4" /> My Appointments
            </button>
            <button
              type="button"
              onClick={() => handleTabChange("book")}
              aria-pressed={activeTab === "book"}
              className={`s26-lift flex h-10 items-center gap-2 rounded-full px-5 text-sm font-bold ${
                activeTab === "book"
                  ? "bg-wha-navy text-white"
                  : "bg-transparent text-wha-navy hover:bg-wha-ice"
              }`}
            >
              <Calendar className="w-4 h-4" /> Book a Treatment
            </button>
          </div>
        </div>

        {/* Tab Content Panels */}
        <div className="transition-all duration-300">
          {activeTab === "book" ? (
            <BookingWizard />
          ) : (
            <BookingList />
          )}
        </div>
      </div>
    </main>
  );
}
