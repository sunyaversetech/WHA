"use client";
import { Suspense } from "react";
import BookingsPage from "@/components/Dashboard/v2026/BookingsPage";

export default function BusinessBookingsPage() {
  return (
    <Suspense fallback={null}>
      <BookingsPage />
    </Suspense>
  );
}
