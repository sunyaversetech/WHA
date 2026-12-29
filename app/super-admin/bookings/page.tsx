import type { Metadata } from "next";
import BookingsScreen from "@/components/SuperAdmin/Bookings/BookingsScreen";

export const metadata: Metadata = { title: "Bookings & orders · Admin" };

export default function Page() {
  return <BookingsScreen />;
}
