"use client";
import { Suspense } from "react";
import ClientsPage from "@/components/Dashboard/v2026/ClientsPage";

export default function BusinessClientsPage() {
  return (
    <Suspense fallback={null}>
      <ClientsPage />
    </Suspense>
  );
}
