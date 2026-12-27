import Calendar from "@/components/Dashboard/Calendar/Calendar";

export default function CalendarPage() {
  return (
    // Full-bleed inside the dashboard frame (cancels its page padding).
    <div className="-mx-4 -my-5 lg:-mx-7 lg:-my-6">
      <Calendar />
    </div>
  );
}
