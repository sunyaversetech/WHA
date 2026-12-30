"use client";

import React, { useState, useRef, useEffect } from "react";
import dynamic from "next/dynamic";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useBusinessSignup } from "@/services/Auth/auth.service";
import { useSession } from "next-auth/react";
import {
  ChevronLeft,
  X,
  Check,
  ArrowRight,
  MoveLeft,
} from "lucide-react";
import { BUSINESS_CATEGORIES } from "@/lib/data/business-categories";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { INPUT } from "./LoginPage";

const LocationMap = dynamic(() => import("./LocationMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-80 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center">
      <span className="text-sm text-slate-400">Loading map…</span>
    </div>
  ),
});

// ─── Types ────────────────────────────────────────────────────────────────────

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

// Intro, then: name and category, address, confirm. Everything else (phone,
// ABN, photos, opening hours) is filled in afterwards from the dashboard's
// setup checklist, before requesting verification.
const TOTAL_STEPS = 4;

// ─── Schema ───────────────────────────────────────────────────────────────────

// No name, email or password here: the business is added to the account of
// the person who is signed in.
export const signupSchema = z
  .object({
    _id: z.string().optional(),
    business_name: z.string().min(2, "Business name is required"),
    business_category: z.string().min(1, "Please select a category"),
    city: z.string().optional(),
    location: z
      .string()
      .min(1, "Please select your business address from the dropdown"),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    accpetalltermsandcondition: z.boolean().refine((v) => v === true, {
      message: "You must accept the terms",
    }),
    category: z.literal("business"),
  });

export type SingUPFormSchema = z.infer<typeof signupSchema>;

const STEP_FIELDS: Record<number, (keyof SingUPFormSchema)[]> = {
  2: ["business_name", "business_category"],
  3: ["city", "location"],
  4: ["accpetalltermsandcondition"],
};

// ─── Shared sub-components ────────────────────────────────────────────────────

function SectionHeader({
  tag,
  title,
  sub,
}: {
  tag?: string;
  title: string;
  sub: string;
}) {
  return (
    <div className="mb-10">
      {tag && (
        <p className="text-xs font-bold text-primary uppercase tracking-widest mb-2">
          {tag}
        </p>
      )}
      <h2 className="text-2xl md:text-[32px] font-extrabold text-slate-900 mb-2.5 tracking-tight leading-tight">
        {title}
      </h2>
      <p className="text-[15px] text-slate-500 leading-relaxed">{sub}</p>
    </div>
  );
}

function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-6">
      <Label className="mb-1.5 block text-slate-900 font-semibold text-sm">
        {label}
      </Label>
      {children}
      {hint && (
        <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">{hint}</p>
      )}
      {error && <p className="text-sm text-red-500 mt-1">{error}</p>}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function BusinessSignupPage() {
  const router = useRouter();
  const { mutate, isPending } = useBusinessSignup();
  const { data: session, update } = useSession();
  const [finishing, setFinishing] = useState(false);

  const [step, setStep] = useState(1);

  const {
    register,
    handleSubmit,
    control,
    trigger,
    setValue,
    formState: { errors },
  } = useForm<SingUPFormSchema>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      business_name: "",
      business_category: "",
      city: "",
      location: "",
      accpetalltermsandcondition: false,
      category: "business",
    },
    mode: "onChange",
  });

  const progress = ((step - 1) / (TOTAL_STEPS - 1)) * 100;

  const goNext = async () => {
    const fields = STEP_FIELDS[step];
    if (fields?.length) {
      const ok = await trigger(fields);
      if (!ok) return;
    }
    setStep((s) => Math.min(s + 1, TOTAL_STEPS));
  };

  const goBack = () => {
    if (step <= 1) {
      router.push("/dashboard/businesses");
      return;
    }
    setStep((s) => s - 1);
  };

  // ── Submit ──────────────────────────────────────────────────────────────────
  const onSubmit = (data: SingUPFormSchema) => {
    const fd = new FormData();
    fd.append("business_name", data.business_name);
    fd.append("business_category", data.business_category);
    if (data.city) fd.append("city", data.city);
    fd.append("location", data.location);
    if (data.latitude) fd.append("latitude", String(data.latitude));
    if (data.longitude) fd.append("longitude", String(data.longitude));

    mutate(fd as any, {
      onSuccess: async (res: any) => {
        toast.success("Business added. Now finish its profile.");
        const businessId = res?.businessId ?? res?.data?.businessId;
        // Open the new business's dashboard: switch this session to act for it.
        setFinishing(true);
        try {
          if (businessId) await update({ switch: { mode: "business", business_id: businessId } });
        } finally {
          // The setup checklist: finish the profile, then request verification.
          router.push(businessId ? "/dashboard/setup" : "/dashboard/businesses");
        }
      },
      onError: (err: any) => {
        // The request helper throws the response body as the error's text.
        let data: { message?: string; code?: string } = {};
        try {
          data = JSON.parse(err?.message ?? "");
        } catch {
          // not JSON: a network failure
        }
        toast.error(data.message || "We couldn't add your business. Please try again.");
        // Signed out meanwhile, or the plan limit was reached in another tab.
        if (data.code === "SIGN_IN_REQUIRED") router.push("/auth/business/signup");
        if (data.code === "TOO_MANY_BUSINESSES") router.push("/dashboard/businesses");
      },
    });
  };

  return (
    <div className="h-[70vh] sm:min-h-screen  bg-white">
      {/* Progress bar */}
      {step > 1 && (
        <div className="fixed top-0 left-0 right-0 h-0.75 z-50 bg-slate-100">
          <div
            className="h-full bg-linear-to-r from-primary to-[#3771db] transition-[width_.3s_ease]"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}

      {/* Step 1: Intro */}
      {step === 1 && (
        <StepIntro
          onContinue={() => setStep(2)}
          onClose={() => router.push("/dashboard/businesses")}
        />
      )}

      {/* Steps 2–4 */}
      {step > 1 && (
        <>
          {/* Fixed top bar */}
          <div className="fixed top-0.75 left-0 right-0 h-15 z-40 bg-white border-b border-slate-100 flex items-center justify-between px-6">
            <Button
              variant="outline"
              size="icon"
              className="rounded-full w-9 h-9"
              onClick={goBack}>
              <ChevronLeft size={18} />
            </Button>
            <span className="text-sm text-slate-400 font-medium">
              Step {step - 1} of {TOTAL_STEPS - 1}
            </span>
            {step < TOTAL_STEPS ? (
              <Button onClick={goNext} className="gap-2">
                Continue <ArrowRight size={15} />
              </Button>
            ) : (
              <Button
                onClick={handleSubmit(onSubmit)}
                disabled={isPending || finishing}
                className="gap-2">
                {isPending || finishing ? "Adding your business…" : "Add business"}
                {!isPending && !finishing && <ArrowRight size={15} />}
              </Button>
            )}
          </div>

          {/* Scrollable content */}
          <div className="pt-20 min-h-screen">
            <div className="max-w-175 mx-auto px-6 py-10 pb-24">
              {step === 2 && (
                <>
                  <StepEssentials register={register} errors={errors} />
                  <StepCategory control={control} errors={errors} />
                </>
              )}
              {step === 3 && (
                <StepLocation errors={errors} setValue={setValue} />
              )}
              {step === 4 && (
                <StepConfirm
                  errors={errors}
                  control={control}
                  ownerName={session?.user?.name}
                  ownerEmail={session?.user?.email}
                />
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ─── Step 1: Intro ────────────────────────────────────────────────────────────

function StepIntro({
  onContinue,
  onClose,
}: {
  onContinue: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  return (
    <div className="min-h-screen flex">
      {/* Left: marketing */}
      <div style={{ marginBottom: 24 }}>
        <Button
          variant={"ghost"}
          className="cursor-pointer w-10 h-10 absolute top-10 left-2 sm:left-10 rounded-full!"
          onClick={() => router.back()}>
          <MoveLeft className="cursor-pointer" />
        </Button>
      </div>
      <div className="flex-1 flex flex-col justify-center px-8 md:px-16 lg:px-24 py-16 bg-slate-50">
        <h1 className="text-3xl md:text-4xl lg:text-5xl font-black text-slate-900 leading-tight max-w-xl tracking-tight">
          Get published on the{" "}
          <span className="text-primary">most popular marketplace</span> to grow
          your business
        </h1>
        <Button onClick={onContinue} className="md:hidden mt-9 w-fit gap-2">
          Get started <ArrowRight size={15} />
        </Button>
      </div>
      {/* Right: step list */}
      <div className="hidden md:flex w-[clamp(320px,42%,520px)] shrink-0 flex-col px-10 lg:px-16 py-16 border-l border-slate-100">
        <div className="flex justify-end gap-3 mb-16">
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button onClick={onContinue} className="gap-2">
            Continue <ArrowRight size={15} />
          </Button>
        </div>
        <div className="flex flex-col gap-9">
          {[
            {
              n: 1,
              t: "Tell us the basics",
              d: "Your business name, its category and its address. It takes about a minute",
            },
            {
              n: 2,
              t: "Finish your profile",
              d: "From your dashboard, add a phone number, ABN, a short description and at least three photos",
            },
            {
              n: 3,
              t: "Request verification",
              d: "We review your business, and once it is approved it goes live and can take bookings",
            },
          ].map(({ n, t, d }) => (
            <div key={n} className="flex gap-4 items-start">
              <div className="w-9 h-9 rounded-full shrink-0 bg-primary/10 text-primary flex items-center justify-center font-bold text-[15px]">
                {n}
              </div>
              <div>
                <p className="font-bold text-base text-slate-900 mb-1">{t}</p>
                <p className="text-sm text-slate-500 leading-relaxed">{d}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Step 2: Venue Essentials ─────────────────────────────────────────────────

function StepEssentials({ register, errors }: any) {
  return (
    <div>
      <SectionHeader
        tag="Your business"
        title="What is your business called?"
        sub="The name clients will see on WHA. You can add your phone number, photos and opening hours after this."
      />
      <Field
        label="Business name"
        error={errors.business_name?.message}
        hint="Public name visible to your clients when booking online. E.g. Trendy Salon Sydney">
        <Input
          {...register("business_name")}
          placeholder="E.g. Trendy Salon Sydney"
          className="h-12 text-base"
          style={INPUT}
          onFocus={(e) => (e.currentTarget.style.borderColor = "#0f172a")}
          onBlur={(e) => (e.currentTarget.style.borderColor = "#e2e8f0")}
        />
      </Field>
    </div>
  );
}

// ─── Step 3: Category ─────────────────────────────────────────────────────────

function StepCategory({ control, errors }: any) {
  return (
    <div>
      <p className="mb-3 mt-8 text-sm font-semibold text-slate-900">
        Which category fits best?
      </p>
      <Controller
        name="business_category"
        control={control}
        render={({ field }) => (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">
            {BUSINESS_CATEGORIES.map((cat) => {
              const active = field.value === cat.value;
              const Icon = cat.icon;
              return (
                <button
                  key={cat.value}
                  type="button"
                  onClick={() => field.onChange(cat.value)}
                  className={cn(
                    "border-2 rounded-2xl p-5 cursor-pointer transition-all flex flex-col items-center gap-2.5 text-center relative",
                    active
                      ? "border-primary bg-primary/5"
                      : "border-slate-200 bg-white hover:border-slate-300",
                  )}>
                  {active && (
                    <div className="absolute top-2 right-2 w-4.5 h-4.5 rounded-full bg-primary flex items-center justify-center">
                      <Check size={10} className="text-white" strokeWidth={3} />
                    </div>
                  )}
                  <div
                    className={cn(active ? "text-primary" : "text-slate-500")}>
                    <Icon size={26} strokeWidth={1.5} />
                  </div>
                  <span
                    className={cn(
                      "text-sm font-semibold leading-tight",
                      active ? "text-primary" : "text-slate-900",
                    )}>
                    {cat.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      />
      {errors.business_category && (
        <p className="text-sm text-red-500 mt-3">
          {errors.business_category.message}
        </p>
      )}
    </div>
  );
}

// ─── Step 5: Location & City ──────────────────────────────────────────────────

function StepLocation({
  errors,
  setValue,
}: {
  errors: any;
  setValue: any;
}) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<NominatimResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isReverseGeocoding, setIsReverseGeocoding] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [locationPicked, setLocationPicked] = useState(false);
  const [touched, setTouched] = useState(false);
  const [markerLat, setMarkerLat] = useState<number | null>(null);
  const [markerLng, setMarkerLng] = useState<number | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const searchAddress = async (q: string) => {
    if (q.trim().length < 3) {
      setSuggestions([]);
      setShowDropdown(false);
      setIsSearching(false);
      return;
    }
    setIsSearching(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&countrycodes=au&limit=6&addressdetails=1`,
        { headers: { "Accept-Language": "en" } },
      );
      const data: NominatimResult[] = await res.json();
      setSuggestions(data);
      setShowDropdown(data.length > 0);
    } catch {
      setSuggestions([]);
    }
    setIsSearching(false);
  };

  const handleQueryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    setQuery(v);
    setLocationPicked(false);
    setTouched(true);
    setValue("location", "");
    setValue("latitude", undefined);
    setValue("longitude", undefined);

    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (v.trim().length < 3) {
      setSuggestions([]);
      setShowDropdown(false);
      return;
    }
    debounceRef.current = setTimeout(() => searchAddress(v), 450);
  };

  const handleSelect = (s: NominatimResult) => {
    const lat = parseFloat(s.lat);
    const lng = parseFloat(s.lon);
    setQuery(s.display_name);
    setValue("location", s.display_name);
    setValue("latitude", lat);
    setValue("longitude", lng);
    setMarkerLat(lat);
    setMarkerLng(lng);
    setLocationPicked(true);
    setShowDropdown(false);
    setSuggestions([]);
  };

  const handleMapDragEnd = async (lat: number, lng: number) => {
    setMarkerLat(lat);
    setMarkerLng(lng);
    setIsReverseGeocoding(true);
    setTouched(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`,
        { headers: { "Accept-Language": "en" } },
      );
      const data = await res.json();
      const address: string =
        data.display_name ?? `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      setQuery(address);
      setValue("location", address);
      setValue("latitude", lat);
      setValue("longitude", lng);
      setLocationPicked(true);
    } catch {
      const address = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      setQuery(address);
      setValue("location", address);
      setValue("latitude", lat);
      setValue("longitude", lng);
      setLocationPicked(true);
    }
    setIsReverseGeocoding(false);
  };

  const clearLocation = () => {
    setQuery("");
    setValue("location", "");
    setValue("latitude", undefined);
    setValue("longitude", undefined);
    setMarkerLat(null);
    setMarkerLng(null);
    setLocationPicked(false);
    setTouched(false);
    setSuggestions([]);
  };

  const busy = isSearching || isReverseGeocoding;
  const showSearchError =
    (touched && query.trim().length > 0 && !locationPicked) ||
    (!locationPicked && !!errors.location?.message);

  return (
    <div>
      <SectionHeader
        title="Where is your business located?"
        sub="Search and select your address. Once selected, drag the pin on the map to fine-tune your exact location."
      />

      {/* Address autocomplete */}
      <Field
        label="Location address"
        hint={
          locationPicked
            ? undefined
            : "Search and select from the dropdown — Australia only."
        }
        error={
          showSearchError
            ? touched && query.trim().length > 0 && !locationPicked
              ? "Please select an address from the dropdown"
              : errors.location?.message
            : undefined
        }>
        <div className="relative">
          <Input
            value={query}
            onChange={handleQueryChange}
            onFocus={() => {
              if (suggestions.length > 0) setShowDropdown(true);
            }}
            onBlur={() => setTimeout(() => setShowDropdown(false), 180)}
            placeholder="e.g. 115 George Street, Sydney NSW"
            style={INPUT}
          />

          {/* Right icon */}
          <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center">
            {busy && (
              <div className="w-4 h-4 rounded-full border-2 border-slate-200 border-t-primary animate-spin" />
            )}
            {!busy && locationPicked && (
              <Check size={16} className="text-emerald-500" />
            )}
            {!busy && !locationPicked && query && (
              <button
                type="button"
                onClick={clearLocation}
                className="text-slate-400 hover:text-slate-600 transition-colors flex items-center">
                <X size={16} />
              </button>
            )}
          </div>

          {showDropdown && suggestions.length > 0 && (
            <div className="absolute top-[calc(100%+4px)] left-0 right-0 z-50 bg-white border border-slate-200 rounded-xl shadow-xl max-h-64 overflow-y-auto">
              {suggestions.map((s, idx) => (
                <button
                  key={s.place_id}
                  type="button"
                  onMouseDown={() => handleSelect(s)}
                  className={cn(
                    "w-full text-left px-4 py-3 text-sm text-slate-900 leading-relaxed hover:bg-primary/5 transition-colors",
                    idx < suggestions.length - 1 && "border-b border-slate-100",
                  )}>
                  {s.display_name}
                </button>
              ))}
            </div>
          )}
        </div>
      </Field>

      {markerLat !== null && markerLng !== null && (
        <div className="relative z-0 mb-7">
          <p className="text-sm text-slate-400 mb-2 -mt-2">
            {isReverseGeocoding
              ? "Looking up address…"
              : "Drag the pin to fine-tune your exact location"}
          </p>
          <LocationMap
            lat={markerLat}
            lng={markerLng}
            onDragEnd={handleMapDragEnd}
          />
        </div>
      )}

      {/* <Field label="City" error={errors.city?.message}>
        <Controller
          name="city"
          control={control}
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger className="h-12 text-base">
                <SelectValue placeholder="Select your city" />
              </SelectTrigger>
              <SelectContent>
                {CITIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </Field> */}
    </div>
  );
}

// ─── Last step: whose business this is, and the terms ────────────────────────

function StepConfirm({ errors, control, ownerName, ownerEmail }: any) {
  return (
    <div>
      <SectionHeader
        tag="Almost done"
        title="Add this business to your account"
        sub="You will own this business and manage it from your WHA account. Next you'll finish its profile, then request verification so it can go live."
      />

      <div className="mb-8 rounded-xl border border-slate-200 bg-slate-50 px-5 py-4">
        <p className="m-0 text-xs font-semibold uppercase tracking-wide text-slate-400">
          Owner
        </p>
        <p className="m-0 mt-1 text-base font-semibold text-slate-900">
          {ownerName || "Your account"}
        </p>
        {ownerEmail && <p className="m-0 text-sm text-slate-500">{ownerEmail}</p>}
      </div>

      {/* Terms */}
      <Controller
        name="accpetalltermsandcondition"
        control={control}
        render={({ field }) => (
          <div className="flex items-start gap-3 mb-2">
            <Checkbox
              id="terms"
              checked={field.value}
              onCheckedChange={field.onChange}
              className="mt-0.5"
            />
            <Label
              htmlFor="terms"
              className="text-sm text-slate-500 leading-relaxed font-normal cursor-pointer">
              I agree to the{" "}
              <a
                href="/terms-and-conditions"
                className="text-primary font-semibold hover:underline">
                Terms & Conditions
              </a>{" "}
              and{" "}
              <a
                href="/privacy-policy"
                className="text-primary font-semibold hover:underline">
                Privacy Policy
              </a>
            </Label>
          </div>
        )}
      />
      {errors.accpetalltermsandcondition && (
        <p className="text-sm text-red-500 mb-4">
          {errors.accpetalltermsandcondition.message}
        </p>
      )}
    </div>
  );
}
