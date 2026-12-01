"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import Image from "next/image";
import { format, addDays, formatDate } from "date-fns";
import {
  Clock,
  ChevronRight,
  Shuffle,
  Loader2,
  User,
  ChevronLeft,
  MapPin,
  Layers,
  Timer,
  Minus,
  Plus,
  CreditCard,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useRouter, useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import BookingCheckout from "./BookingCheckout";

import {
  ServiceType,
  EmployeeType,
  useGetAvailableSlots,
  useCreateBookingLock,
  useCreateBooking,
} from "@/services/booking.service";
import { useSession } from "next-auth/react";
import { useAuthModal } from "@/components/Auth/DialogLogin/use-auth-model";

const _lockedServiceIdRef = { current: "" };
const _lockedStartTimeRef = { current: "" };
const _lockedItemsPayloadRef: {
  current: { service_id: string; quantity: number; multiplier: number }[];
} = { current: [] };

interface BookingContainerProps {
  services: ServiceType[];
}

type StepType = "professionals" | "time";

const SERVICES_PREVIEW_COUNT = 3;

function formatDurationLabel(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours === 0) return `${mins} mins`;
  if (mins === 0) return hours === 1 ? "1 hr" : `${hours} hrs`;
  return `${hours} ${hours === 1 ? "hr" : "hrs"} ${mins} mins`;
}

/** Returns the bookable quantity cap for a service (resource_based uses max_concurrent_bookings) */
function getServiceMaxQty(s: ServiceType): number {
  if (s.service_type === "resource_based")
    return s.max_concurrent_bookings ?? 0;
  return 0; // employee_based and group_session don't have multi-quantity booking
}

// Lifted to module scope (not a closure inside BookingContainer) so it isn't
// redefined every render, matching the fix applied to ReviewCard/Comment.tsx
// for the same react-hooks/static-components rule.
function ServiceListItem({
  service,
  onBook,
}: {
  service: ServiceType;
  onBook: () => void;
}) {
  return (
    <div className="group relative flex items-center gap-4 w-full justify-between p-5 bg-white border border-slate-100 rounded-2xl shadow-sm hover:shadow-lg hover:-translate-y-0.5 hover:border-primary/20 transition-all duration-300 overflow-hidden">
      <span className="absolute inset-y-0 left-0 w-1 bg-primary scale-y-0 group-hover:scale-y-100 transition-transform duration-300 origin-center" />
      <div className="space-y-1.5 pr-2 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[10px] uppercase font-bold text-primary tracking-wider bg-primary/10 px-2 py-0.5 rounded-md">
            {service.category}
          </span>
          {getServiceMaxQty(service) > 0 && (
            <span className="text-[10px] uppercase font-bold text-amber-600 tracking-wider bg-amber-50 px-2 py-0.5 rounded-md flex items-center gap-1">
              <Layers className="w-2.5 h-2.5" /> Max Qty:{" "}
              {getServiceMaxQty(service)}
            </span>
          )}
        </div>
        <h3 className="font-bold text-base text-slate-900 pt-1 truncate group-hover:text-primary transition-colors">
          {service.name}
        </h3>
        <div className="flex items-center gap-3 flex-wrap">
          <p className="text-xs text-slate-400 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            {service.duration_type === "not_fixed"
              ? "Flexible duration"
              : `${service.base_duration} mins`}
          </p>
          <p className="text-sm font-extrabold text-slate-900">
            AUD {service.base_price}
          </p>
        </div>
      </div>
      <Button
        onClick={onBook}
        className="shrink-0 px-5 rounded-xl border border-slate-200 hover:bg-primary hover:text-white hover:border-primary font-semibold"
        variant="outline">
        Book
      </Button>
    </div>
  );
}

export default function BookingContainer({ services }: BookingContainerProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session } = useSession();
  const { onOpen } = useAuthModal();

  const [activeTab, setActiveTab] = useState<string>("Featured");
  const [isDialogOpen, setIsDialogOpen] = useState<boolean>(false);
  const [currentStep, setCurrentStep] = useState<StepType>("professionals");

  const [selectedServices, setSelectedServices] = useState<ServiceType[]>([]);
  const [selectedMultipliers, setSelectedMultipliers] = useState<
    Record<string, number>
  >({});
  const [selectedQuantities, setSelectedQuantities] = useState<
    Record<string, number>
  >({});
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeType | null>(
    null,
  );
  const [isNoPreference, setIsNoPreference] = useState<boolean>(true);
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [selectedSlot, setSelectedSlot] = useState<string>("");
  const [hasAutoAdvancedDate, setHasAutoAdvancedDate] = useState(false);

  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [activeLockId, setActiveLockId] = useState<string | null>(null);
  const [calculatedPrice, setCalculatedPrice] = useState<number>(0);
  const [checkoutSummary, setCheckoutSummary] = useState<{
    serviceName: string;
    employeeName?: string | null;
    startTime: string;
    duration: number;
  } | null>(null);

  const lockMutation = useCreateBookingLock();
  const bookingMutation = useCreateBooking();

  const categories = useMemo(
    () => ["Featured", ...Array.from(new Set(services.map((s) => s.category)))],
    [services],
  );

  const filteredDashboardServices = services.filter((s) =>
    activeTab === "Featured"
      ? s.is_active
      : s.category === activeTab && s.is_active,
  );
  const visibleDashboardServices = filteredDashboardServices.slice(
    0,
    SERVICES_PREVIEW_COUNT,
  );
  const hasMoreDashboardServices =
    filteredDashboardServices.length > SERVICES_PREVIEW_COUNT;
  const [servicesDrawerOpen, setServicesDrawerOpen] = useState(false);

  // Only employee_based services have professionals to select
  const isEmployeeBasedSelection = useMemo(
    () =>
      selectedServices.every(
        (s) => !s.service_type || s.service_type === "employee_based",
      ),
    [selectedServices],
  );

  const dynamicAvailableEmployees = useMemo(() => {
    if (!isEmployeeBasedSelection) return [];
    const empMap = new Map<string, EmployeeType>();
    selectedServices.forEach((srv) => {
      if (Array.isArray(srv.assigned_employees)) {
        srv.assigned_employees.forEach((emp) => {
          if (emp && emp._id) empMap.set(emp._id, emp);
        });
      }
    });
    return Array.from(empMap.values());
  }, [selectedServices, isEmployeeBasedSelection]);

  const primaryServiceId = selectedServices[0]?._id ?? "";

  const businessId = useMemo(() => {
    const rawBusiness = services[0]?.business_id;
    if (!rawBusiness) return "";
    return typeof rawBusiness === "object"
      ? rawBusiness._id || rawBusiness.id || ""
      : rawBusiness;
  }, [services]);

  const formattedDate = format(selectedDate, "yyyy-MM-dd");

  const employeeParam =
    isNoPreference || !selectedEmployee ? "any" : selectedEmployee._id;

  const finalPrice = useMemo(
    () =>
      selectedServices.reduce((acc, curr) => {
        const mult = selectedMultipliers[curr._id] || 1;
        const qty = selectedQuantities[curr._id] || 1;
        return acc + curr.base_price * mult * qty;
      }, 0),
    [selectedServices, selectedMultipliers, selectedQuantities],
  );

  const finalDuration = useMemo(
    () =>
      selectedServices.reduce((acc, curr) => {
        if (curr.duration_type === "not_fixed") return acc;
        const mult = selectedMultipliers[curr._id] || 1;
        return acc + curr.base_duration * mult;
      }, 0),
    [selectedServices, selectedMultipliers],
  );

  const hasFlexibleDuration = useMemo(
    () => selectedServices.some((s) => s.duration_type === "not_fixed"),
    [selectedServices],
  );

  const maxBookingDays = useMemo(
    () => Array.from({ length: 7 }).map((_, i) => addDays(new Date(), i)),
    [],
  );

  const isMutationLoading = lockMutation.isPending || bookingMutation.isPending;

  const { data: slotsData, isLoading: isLoadingSlots } = useGetAvailableSlots(
    primaryServiceId,
    formattedDate,
    employeeParam === "any" ? null : employeeParam,
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    businessId,
    finalDuration,
  );

  useEffect(() => {
    if (
      currentStep === "time" &&
      !isLoadingSlots &&
      !hasAutoAdvancedDate &&
      slotsData?.available_slots?.length === 0
    ) {
      const todayStr = format(new Date(), "yyyy-MM-dd");
      if (formattedDate === todayStr) {
        setTimeout(() => {
          setSelectedDate(addDays(new Date(), 1));
          setHasAutoAdvancedDate(true);
        }, 0);
      }
    }
  }, [
    currentStep,
    isLoadingSlots,
    slotsData,
    formattedDate,
    hasAutoAdvancedDate,
  ]);

  const handleOpenBookingWizard = (service: ServiceType) => {
    if (!session) {
      return onOpen();
    }
    const hasEmployees =
      service.service_type === "employee_based" &&
      (service.assigned_employees?.length ?? 0) > 0;
    setSelectedServices([service]);
    setSelectedMultipliers({ [service._id]: 1 });
    setSelectedQuantities({ [service._id]: 1 });
    setCurrentStep(hasEmployees ? "professionals" : "time");
    setIsNoPreference(true);
    setSelectedEmployee(null);
    setSelectedDate(new Date());
    setSelectedSlot("");
    setHasAutoAdvancedDate(false);
    setIsDialogOpen(true);
  };

  // Deep link from a search-results card's time-slot button
  // (?book_service=&book_date=&book_slot=) — opens straight to the time
  // step with that slot pre-selected instead of the usual service-picker
  // entry point. Re-fetches/re-renders the slot through the normal
  // useGetAvailableSlots call below, so a slot that's gone stale between
  // the search page and this click still gets caught.
  const appliedDeepLinkRef = useRef(false);
  useEffect(() => {
    if (appliedDeepLinkRef.current || services.length === 0) return;
    const serviceId = searchParams.get("book_service");
    const dateStr = searchParams.get("book_date");
    const slot = searchParams.get("book_slot");
    if (!serviceId || !dateStr || !slot) return;

    const service = services.find((s) => s._id === serviceId && s.is_active);
    if (!service) return;
    appliedDeepLinkRef.current = true;

    if (!session) {
      onOpen();
      return;
    }
    // One-time sync from the URL (a deep link, not derivable from render) —
    // intentionally several setState calls rather than a single object, to
    // match handleOpenBookingWizard's shape above.
    /* eslint-disable react-hooks/set-state-in-effect -- one-time deep-link read from the URL, not derivable from props/state */
    setSelectedServices([service]);
    setSelectedMultipliers({ [service._id]: 1 });
    setSelectedQuantities({ [service._id]: 1 });
    setIsNoPreference(true);
    setSelectedEmployee(null);
    setSelectedDate(new Date(`${dateStr}T00:00:00`));
    setSelectedSlot(slot);
    setHasAutoAdvancedDate(true);
    setCurrentStep("time");
    setIsDialogOpen(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [services, searchParams, session, onOpen]);

  const handleSelectMultiplier = (serviceId: string, value: number) => {
    setSelectedMultipliers({ ...selectedMultipliers, [serviceId]: value });
  };

  const handleUpdateQuantity = (
    serviceId: string,
    delta: number,
    maxInventory?: number,
  ) => {
    const currentQty = selectedQuantities[serviceId] || 1;
    const nextQty = currentQty + delta;
    const maxAllowed = maxInventory !== undefined ? maxInventory : 99;
    if (nextQty >= 1 && nextQty <= maxAllowed) {
      setSelectedQuantities({ ...selectedQuantities, [serviceId]: nextQty });
    }
  };

  const handleNextStep = () => {
    if (currentStep === "professionals") {
      setCurrentStep("time");
    } else if (currentStep === "time") {
      handleExecuteBookingAndPaymentPipeline();
    }
  };

  const handleBackStep = () => {
    if (currentStep === "professionals") {
      handleGlobalWizardReset();
    } else if (currentStep === "time") {
      setHasAutoAdvancedDate(false);
      if (dynamicAvailableEmployees.length > 0) {
        setCurrentStep("professionals");
      } else {
        handleGlobalWizardReset();
      }
    }
  };

  const handleGlobalWizardReset = () => {
    _lockedServiceIdRef.current = "";
    _lockedStartTimeRef.current = "";
    _lockedItemsPayloadRef.current = [];

    setIsDialogOpen(false);
    setCurrentStep("professionals");
    setSelectedServices([]);
    setSelectedMultipliers({});
    setSelectedQuantities({});
    setSelectedEmployee(null);
    setIsNoPreference(true);
    setSelectedSlot("");
    setActiveLockId(null);
    setCalculatedPrice(0);
    setCheckoutSummary(null);
    setIsPaymentModalOpen(false);
    setHasAutoAdvancedDate(false);
  };

  // ─── BOOKING PIPELINE ─────────────────────────────────────────────────────

  const handleExecuteBookingAndPaymentPipeline = async () => {
    if (selectedServices.length === 0 || !selectedSlot) return;

    try {
      const slotRemaining = slotsData?.slot_remaining?.[selectedSlot];
      const itemsPayload = selectedServices.map((srv) => {
        const rawQty = selectedQuantities[srv._id] || 1;
        const quantity =
          srv.service_type === "resource_based" && slotRemaining != null
            ? Math.min(rawQty, slotRemaining)
            : rawQty;
        return {
          service_id: srv._id,
          quantity,
          multiplier: selectedMultipliers[srv._id] || 1,
        };
      });

      const resolvedServiceId = primaryServiceId || selectedServices[0]?._id;
      if (!resolvedServiceId) {
        toast.error("No service selected. Please try again.");
        return;
      }

      _lockedServiceIdRef.current = resolvedServiceId;
      _lockedStartTimeRef.current = selectedSlot;
      _lockedItemsPayloadRef.current = itemsPayload;

      const lockPayload = {
        business_id: businessId,
        service_id: resolvedServiceId,
        employee_id: isNoPreference ? null : selectedEmployee?._id,
        start_time: selectedSlot,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        inventory_quantity: selectedQuantities[resolvedServiceId] || 1,
        items: itemsPayload,
      };

      const lockRes = await lockMutation.mutateAsync(lockPayload as any);
      const targetLockId = lockRes?.lock_id;

      if (!targetLockId) {
        throw new Error("Could not allocate secure reservation lock.");
      }

      const totalDue = lockRes?.total_price ?? finalPrice;

      setActiveLockId(targetLockId);
      setCalculatedPrice(totalDue);
      setCheckoutSummary({
        serviceName: selectedServices.map((s) => s.name).join(", "),
        employeeName: isNoPreference
          ? "Any Available Professional"
          : (selectedEmployee?.full_name ?? null),
        startTime: selectedSlot,
        duration: finalDuration,
      });
      setIsPaymentModalOpen(true);
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          err.message ||
          "Failed to initialize holding window.",
      );
    }
  };

  const handleFinalizeBookingDatabaseInsertion = async (
    paymentIntentId: string,
  ) => {
    const serviceIdToSubmit = _lockedServiceIdRef.current;
    const rawStartTime = _lockedStartTimeRef.current;
    const itemsPayload = _lockedItemsPayloadRef.current;

    if (!activeLockId) {
      toast.error("Active lock session reference missing.");
      return;
    }

    if (!serviceIdToSubmit) {
      toast.error("Booking data missing. Please refresh and try again.");
      return;
    }

    let cleanStartTime = rawStartTime || new Date().toISOString();
    try {
      const d = new Date(cleanStartTime);
      d.setUTCMilliseconds(0);
      cleanStartTime = d.toISOString();
    } catch {}

    const finalPayload = {
      lock_id: activeLockId,
      service_id: serviceIdToSubmit,
      payment_transaction_id: paymentIntentId,
      payment_status: "paid" as const,
      status: "confirmed" as const,
      start_time: cleanStartTime,
      items: itemsPayload,
    };

    bookingMutation.mutate(finalPayload, {
      onSuccess: () => {
        toast.success("Appointment successfully confirmed and saved!");
        setIsPaymentModalOpen(false);
        handleGlobalWizardReset();
        if (session?.user?.category === "user") {
          router.push(`/dashboard/my-bookings`);
        } else {
          router.push(
            `/dashboard/bookings/success?session_id=${paymentIntentId}`,
          );
        }
      },
      onError: (err: any) => {
        toast.error(
          err?.response?.data?.message ||
            err?.message ||
            "Failed to finalize database records.",
        );
      },
    });
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 py-6 space-y-6 z-1">
      <div className="space-y-6">
        <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-none border-b border-slate-100">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveTab(cat)}
              className={cn(
                "px-5 py-2 text-sm font-medium rounded-full border transition-all whitespace-nowrap",
                activeTab === cat
                  ? "bg-primary text-white border-primary shadow-sm"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-primary/5 hover:border-primary/30 hover:text-primary",
              )}>
              {cat}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4">
          {visibleDashboardServices.map((service) => (
            <ServiceListItem
              key={service._id}
              service={service}
              onBook={() => handleOpenBookingWizard(service)}
            />
          ))}
        </div>

        {hasMoreDashboardServices && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              className="border border-slate-300 rounded-full px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-primary hover:text-white hover:border-primary transition-colors"
              onClick={() => setServicesDrawerOpen(true)}>
              {`Show all ${filteredDashboardServices.length} services`}
            </button>
          </div>
        )}
      </div>

      {/* ─── ALL SERVICES DRAWER (full page, above the fixed header) ─── */}
      <Drawer open={servicesDrawerOpen} onOpenChange={setServicesDrawerOpen}>
        <DrawerContent className="min-h-screen! fixed inset-x-0 bottom-0 top-0! mt-0! rounded-t-none border-none z-[1001]">
          <div className="mx-auto w-full h-full flex flex-col">
            <DrawerHeader className="flex flex-row items-center justify-between border-b px-6">
              <DrawerTitle className="text-2xl">
                {`${filteredDashboardServices.length} services`}
              </DrawerTitle>
              <DrawerClose asChild>
                <Button variant="ghost" size="icon">
                  <X className="h-5 w-5" />
                </Button>
              </DrawerClose>
            </DrawerHeader>
            <div className="flex-1 overflow-y-auto p-6">
              <div className="grid grid-cols-1 gap-4 max-w-3xl mx-auto">
                {filteredDashboardServices.map((service) => (
                  <ServiceListItem
                    key={service._id}
                    service={service}
                    onBook={() => {
                      setServicesDrawerOpen(false);
                      handleOpenBookingWizard(service);
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        </DrawerContent>
      </Drawer>

      {/* ─── BOOKING WIZARD DIALOG ─── */}
      <Dialog
        open={isDialogOpen}
        onOpenChange={(open) => {
          if (!open && !isMutationLoading) handleGlobalWizardReset();
        }}>
        <DialogContent className="w-full md:max-w-5xl z-[1001] p-0 overflow-hidden bg-[#F9F9F9] rounded-none md:rounded-3xl border-none flex flex-col md:flex-row h-dvh md:h-[90vh] md:max-h-180 shadow-2xl">
          {/* Left Step Canvas */}
          {isPaymentModalOpen && activeLockId && checkoutSummary ? (
            <BookingCheckout
              lockId={activeLockId}
              price={calculatedPrice}
              summary={checkoutSummary}
              onClose={() => setIsPaymentModalOpen(false)}
              isConfirming={bookingMutation.isPending}
              onSuccess={handleFinalizeBookingDatabaseInsertion}
            />
          ) : (
            <div className="flex-1 p-6 md:p-8 overflow-y-auto flex flex-col justify-between space-y-6">
              <div>
                {/* Step Header */}
                <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                  {!isMutationLoading ? (
                    <button
                      onClick={handleBackStep}
                      className="flex items-center gap-1 text-xs font-semibold uppercase text-slate-400 hover:text-black transition-colors">
                      <ChevronLeft className="w-4 h-4" /> Back
                    </button>
                  ) : (
                    <div />
                  )}

                  <nav className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {dynamicAvailableEmployees.length > 0 && (
                      <>
                        <span
                          className={cn(
                            currentStep === "professionals" &&
                              "text-primary font-extrabold",
                          )}>
                          Professional
                        </span>
                        <ChevronRight className="w-3 h-3 text-slate-300" />
                      </>
                    )}
                    <span
                      className={cn(
                        currentStep === "time" && "text-primary font-extrabold",
                      )}>
                      Checkout
                    </span>
                  </nav>
                </div>

                {/* STEP 1: PROFESSIONALS */}
                {currentStep === "professionals" && (
                  <div className="space-y-4 pt-4">
                    <div className="space-y-1">
                      <h2 className="text-2xl font-black text-slate-900">
                        Select professional
                      </h2>
                      <p className="text-xs text-slate-400">
                        Pick an assigned specialist or proceed with open
                        parameters.
                      </p>
                    </div>

                    <div className="space-y-2.5">
                      <div
                        onClick={() => {
                          setIsNoPreference(true);
                          setSelectedEmployee(null);
                        }}
                        className={cn(
                          "p-4 bg-white border rounded-2xl cursor-pointer flex items-center justify-between transition-all",
                          isNoPreference
                            ? "border-primary ring-1 ring-primary"
                            : "border-slate-100",
                        )}>
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-indigo-50 flex items-center justify-center text-indigo-600">
                            <Shuffle className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="font-bold text-sm text-slate-900">
                              Any Employee Available
                            </h4>
                            <p className="text-xs text-slate-400">
                              Optimizes calendar open slot metrics automatically
                            </p>
                          </div>
                        </div>
                        <Button
                          variant={isNoPreference ? "default" : "outline"}
                          size="sm"
                          className="rounded-full px-4 text-xs h-8">
                          {isNoPreference ? "Selected" : "Select"}
                        </Button>
                      </div>

                      {dynamicAvailableEmployees.map((emp) => {
                        const isSelected =
                          selectedEmployee?._id === emp._id && !isNoPreference;
                        return (
                          <div
                            key={emp._id}
                            onClick={() => {
                              setIsNoPreference(false);
                              setSelectedEmployee(emp);
                            }}
                            className={cn(
                              "p-4 bg-white border rounded-2xl cursor-pointer flex items-center justify-between transition-all",
                              isSelected
                                ? "border-primary ring-1 ring-primary"
                                : "border-slate-100",
                            )}>
                            <div className="flex items-center gap-3">
                              {emp.employee_photo ? (
                                <Image
                                  src={emp.employee_photo}
                                  alt={emp.full_name}
                                  width={40}
                                  height={40}
                                  className="w-10 h-10 rounded-full object-cover"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                                  <User className="w-4 h-4" />
                                </div>
                              )}
                              <div>
                                <h4 className="font-bold text-sm text-slate-900">
                                  {emp.full_name}
                                </h4>
                                <p className="text-xs text-slate-400">
                                  Assigned Treatment Specialist
                                </p>
                              </div>
                            </div>
                            <Button
                              variant={isSelected ? "default" : "outline"}
                              size="sm"
                              className="rounded-full px-4 text-xs h-8">
                              {isSelected ? "Selected" : "Select"}
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* STEP 3: DATE & TIME */}
                {currentStep === "time" && (
                  <div className="space-y-4 pt-4">
                    <div className="space-y-1">
                      <h2 className="text-2xl font-black text-slate-900">
                        Select date and time
                      </h2>
                      <p className="text-xs text-slate-400">
                        Appointments can be configured up to one week in
                        advance.
                      </p>
                    </div>

                    {/* Date Picker */}
                    <div className="flex gap-1.5 overflow-x-auto pb-1.5 scrollbar-none">
                      {maxBookingDays.map((day) => {
                        const isSameDay =
                          format(selectedDate, "yyyy-MM-dd") ===
                          format(day, "yyyy-MM-dd");
                        return (
                          <button
                            key={day.toISOString()}
                            disabled={isMutationLoading}
                            onClick={() => {
                              setSelectedDate(day);
                              setSelectedSlot("");
                            }}
                            className={cn(
                              "flex flex-col items-center justify-center p-2.5 w-14 rounded-xl border transition-all shrink-0",
                              isSameDay
                                ? "bg-primary border-primary text-white shadow-sm"
                                : "bg-white border-slate-200 text-slate-800 hover:border-slate-300 disabled:opacity-50",
                            )}>
                            <span className="text-[9px] font-bold opacity-80 uppercase">
                              {format(day, "EEE")}
                            </span>
                            <span className="text-base font-black">
                              {format(day, "d")}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Duration Block Picker — fixed-duration resource_based only;
                       a not_fixed service has no base duration to multiply */}
                    {selectedServices.some(
                      (s) =>
                        s.service_type === "resource_based" &&
                        s.duration_type !== "not_fixed",
                    ) && (
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                          <Timer className="w-3 h-3" /> Choose Duration Block:
                        </label>
                        {selectedServices
                          .filter(
                            (s) =>
                              s.service_type === "resource_based" &&
                              s.duration_type !== "not_fixed",
                          )
                          .map((item) => {
                            const currentMult =
                              selectedMultipliers[item._id] || 1;
                            return (
                              <div
                                key={item._id}
                                className="grid grid-cols-4 gap-1.5">
                                {[1, 2, 3, 4].map((multiplierValue) => {
                                  const calculatedMins =
                                    item.base_duration * multiplierValue;
                                  return (
                                    <button
                                      type="button"
                                      key={multiplierValue}
                                      onClick={() => {
                                        handleSelectMultiplier(
                                          item._id,
                                          multiplierValue,
                                        );
                                        setSelectedSlot("");
                                      }}
                                      className={cn(
                                        "py-2 px-1 text-[11px] font-bold rounded-xl border text-center transition-all",
                                        currentMult === multiplierValue
                                          ? "bg-black text-white border-black shadow-sm"
                                          : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100",
                                      )}>
                                      {formatDurationLabel(calculatedMins)}
                                    </button>
                                  );
                                })}
                              </div>
                            );
                          })}
                      </div>
                    )}

                    {/* Duration Summary */}
                    <div className="p-3.5 bg-slate-100/60 rounded-2xl border border-slate-200/40 flex justify-between items-center text-xs">
                      <span className="font-semibold text-slate-500">
                        Total Duration:
                      </span>
                      <span className="font-black text-slate-900 bg-white px-2.5 py-1 rounded-lg border border-slate-200 shadow-sm flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-primary" />{" "}
                        {hasFlexibleDuration
                          ? "Flexible"
                          : formatDurationLabel(finalDuration)}
                      </span>
                    </div>

                    {/* Time Slots */}
                    <div className="space-y-2">
                      <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
                        Available Openings
                      </span>
                      {isLoadingSlots ? (
                        <div className="flex items-center justify-center py-8 text-xs text-slate-400 gap-2">
                          <Loader2 className="w-4 h-4 animate-spin text-primary" />
                          Computing open timelines...
                        </div>
                      ) : slotsData?.available_slots &&
                        slotsData.available_slots.length > 0 ? (
                        <div className="grid grid-cols-4 gap-2 max-h-[190px] overflow-y-auto pr-1">
                          {slotsData.available_slots.map((slot) => (
                            <button
                              key={slot}
                              disabled={isMutationLoading}
                              onClick={() => {
                                setSelectedSlot(slot);
                                selectedServices.forEach((s) => {
                                  if (!selectedQuantities[s._id]) {
                                    setSelectedQuantities((prev) => ({
                                      ...prev,
                                      [s._id]: 1,
                                    }));
                                  }
                                });
                              }}
                              className={cn(
                                "text-center py-2 px-1 rounded-xl text-xs font-bold transition-all border",
                                selectedSlot === slot
                                  ? "bg-primary border-primary text-white shadow-sm"
                                  : "bg-white border-slate-100 text-slate-700 hover:border-slate-300 disabled:opacity-50",
                              )}>
                              {formatDate(new Date(slot), "h:mm a")}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-destructive text-center py-6 bg-red-50 border border-red-100 rounded-2xl font-medium italic">
                          No available openings for this day. Try selecting a
                          different date.
                        </p>
                      )}
                    </div>

                    {/* Quantity Controls (resource_based services only) */}
                    {selectedSlot &&
                      selectedServices.some(
                        (s) => s.service_type === "resource_based",
                      ) && (
                        <div className="pt-2 border-t border-slate-100 space-y-2">
                          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
                            Configure Quantities
                          </span>
                          {selectedServices.map((item) => {
                            if (item.service_type !== "resource_based")
                              return null;
                            // Use remaining available units at this slot, not total capacity
                            const maxAvailable =
                              slotsData?.slot_remaining?.[selectedSlot] ??
                              getServiceMaxQty(item);
                            if (maxAvailable <= 0) return null;
                            const currentQty = Math.min(
                              selectedQuantities[item._id] || 1,
                              maxAvailable,
                            );
                            return (
                              <div
                                key={item._id}
                                className="flex items-center justify-between border border-dashed border-slate-200 bg-white p-3 rounded-xl shadow-sm">
                                <div className="space-y-0.5">
                                  <span className="text-xs font-bold text-slate-800 block">
                                    {item.name}
                                  </span>
                                  <span className="text-[10px] text-slate-400 flex items-center gap-1">
                                    <Layers className="w-3 h-3 text-slate-400" />{" "}
                                    Available: {maxAvailable}
                                  </span>
                                </div>
                                <div className="flex items-center gap-3">
                                  <button
                                    type="button"
                                    disabled={
                                      currentQty <= 1 || isMutationLoading
                                    }
                                    onClick={() =>
                                      handleUpdateQuantity(
                                        item._id,
                                        -1,
                                        maxAvailable,
                                      )
                                    }
                                    className="w-7 h-7 bg-slate-50 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-40">
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <span className="text-sm font-black text-slate-900 w-4 text-center">
                                    {currentQty}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={
                                      currentQty >= maxAvailable ||
                                      isMutationLoading
                                    }
                                    onClick={() =>
                                      handleUpdateQuantity(
                                        item._id,
                                        1,
                                        maxAvailable,
                                      )
                                    }
                                    className="w-7 h-7 bg-slate-50 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-40">
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                {/* Mobile-only: price + proceed CTA (desktop has the right sidebar) */}
                <div className="md:hidden pt-4 border-t border-slate-100 space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-xs text-slate-900">
                      Subtotal Balance
                    </span>
                    <span className="font-black text-lg text-slate-900">
                      AUD {finalPrice}
                    </span>
                  </div>
                  <Button
                    disabled={
                      selectedServices.length === 0 ||
                      (currentStep === "time" && !selectedSlot) ||
                      isMutationLoading
                    }
                    onClick={handleNextStep}
                    className={cn(
                      "w-full font-bold text-xs h-12 rounded-xl flex items-center justify-center gap-2 shadow-md transition-all",
                      currentStep === "time"
                        ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                        : "bg-black hover:bg-slate-900 text-white",
                    )}>
                    {isMutationLoading ? (
                      <div className="flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-white" />
                        <span>Securing hold...</span>
                      </div>
                    ) : currentStep === "time" ? (
                      <>
                        <CreditCard className="w-4 h-4" />
                        <span>Pay Now & Confirm</span>
                      </>
                    ) : (
                      <>
                        <span>Continue</span>
                        <ChevronRight className="w-4 h-4" />
                      </>
                    )}
                  </Button>
                </div>

                <Button
                  variant="ghost"
                  disabled={isMutationLoading}
                  onClick={handleGlobalWizardReset}
                  className="text-xs text-slate-400 hover:text-slate-600 justify-start w-fit p-0 h-auto font-medium disabled:opacity-40">
                  Cancel Registration
                </Button>
              </div>
            </div>
          )}

          {/* Right Sidebar Summary Panel */}
          {!isPaymentModalOpen && !activeLockId && !checkoutSummary && (
            <div className="hidden md:flex md:w-85 bg-white md:border-l border-slate-100 p-6 flex-col justify-between">
              <div className="space-y-6">
                {/* Business Header */}
                <div className="flex gap-3 items-center pb-4 border-b border-slate-100">
                  <div
                    className="w-11 h-11 rounded-xl bg-slate-900 bg-cover bg-center"
                    style={{
                      backgroundImage: `url('${services[0]?.business_id?.image || "/placeholder.svg"}')`,
                    }}
                  />
                  <div>
                    <h4 className="font-black text-slate-900 text-xs">
                      {services[0]?.business_id?.business_name}
                    </h4>
                    <p className="text-[10px] text-slate-400 flex items-center gap-0.5">
                      <MapPin className="w-2.5 h-2.5" />{" "}
                      {services[0]?.business_id?.location?.split(",")[0]},{" "}
                      {services[0]?.business_id?.location?.split(",")[1]}
                    </p>
                  </div>
                </div>

                {/* Selected Services Summary */}
                <div className="space-y-4">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                    Selected Treatments
                  </span>

                  {selectedServices.length > 0 ? (
                    <div className="space-y-3 max-h-[220px] overflow-y-auto pr-1">
                      {selectedServices.map((srv) => {
                        const mult = selectedMultipliers[srv._id] || 1;
                        const qty = selectedQuantities[srv._id] || 1;
                        return (
                          <div
                            key={srv._id}
                            className="flex justify-between items-start text-xs border-b border-slate-50 pb-2">
                            <div>
                              <h5 className="font-bold text-slate-900">
                                {srv.name}
                              </h5>
                              <p className="text-[10px] text-slate-400 mt-0.5 flex flex-col gap-0.5">
                                <span>
                                  Duration:{" "}
                                  {srv.duration_type === "not_fixed"
                                    ? "Flexible"
                                    : formatDurationLabel(
                                        srv.base_duration * mult,
                                      )}
                                </span>
                                {qty > 1 && (
                                  <span className="text-primary font-bold">
                                    Units: ×{qty}
                                  </span>
                                )}
                              </p>
                            </div>
                            <span className="font-bold text-slate-900">
                              AUD {srv.base_price * mult * qty}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 italic text-center py-2">
                      No selections registered.
                    </p>
                  )}

                  {(selectedEmployee || isNoPreference) &&
                    selectedServices.length > 0 && (
                      <div className="pt-2 flex items-center gap-2 text-[11px] font-bold text-slate-600">
                        <User className="w-3.5 h-3.5 text-primary" />
                        <span>
                          Professional:{" "}
                          <span className="text-slate-900">
                            {isNoPreference
                              ? "Any Employee Available"
                              : selectedEmployee?.full_name}
                          </span>
                        </span>
                      </div>
                    )}

                  {selectedSlot && (
                    <div className="bg-purple-50/70 p-3 rounded-xl flex items-center gap-2 text-xs font-bold text-primary">
                      <Clock className="w-4 h-4 text-primary" />
                      <span>
                        {format(selectedDate, "eeee, MMM dd")} at{" "}
                        {formatDate(new Date(selectedSlot), "h:mm a")}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Price & CTA */}
              <div className="space-y-3.5 pt-4 border-t border-slate-100">
                <div className="flex justify-between items-center px-1">
                  <span className="font-bold text-xs text-slate-900">
                    Subtotal Balance
                  </span>
                  <span className="font-black text-xl text-slate-900">
                    AUD {finalPrice}
                  </span>
                </div>

                <Button
                  disabled={
                    selectedServices.length === 0 ||
                    (currentStep === "time" && !selectedSlot) ||
                    isMutationLoading
                  }
                  onClick={handleNextStep}
                  className={cn(
                    "w-full font-bold text-xs h-12 rounded-xl flex items-center justify-center gap-2 shadow-md transition-all",
                    currentStep === "time"
                      ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                      : "bg-black hover:bg-slate-900 text-white",
                  )}>
                  {isMutationLoading ? (
                    <div className="flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>Securing hold...</span>
                    </div>
                  ) : currentStep === "time" ? (
                    <>
                      <CreditCard className="w-4 h-4" />
                      <span>Pay Now & Confirm</span>
                    </>
                  ) : (
                    <>
                      <span>Continue</span>
                      <ChevronRight className="w-4 h-4" />
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ─── STRIPE PAYMENT CHECKOUT MODAL ─── */}
      {/* <div className="z-999">
        {isPaymentModalOpen && activeLockId && checkoutSummary && (
          <BookingCheckout
            lockId={activeLockId}
            price={calculatedPrice}
            summary={checkoutSummary}
            onClose={() => setIsPaymentModalOpen(false)}
            isConfirming={bookingMutation.isPending}
            onSuccess={handleFinalizeBookingDatabaseInsertion}
          />
        )}
      </div> */}
    </div>
  );
}
