"use client";

// Profile: photo, name, mobile, home address and account deletion.
//   name + mobile  PATCH /api/mobile/v1/me            (accepts the website session)
//   address        POST  /api/edit-profile             (location + lat/lng)
//   photo          POST  /api/upload-profile-pic
//   delete         POST  /api/delete-profile
// The sign-in email can't be changed: no route does that today.

import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import z from "zod";
import { signOut, useSession } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Form } from "@/components/ui/form";
import { DeleteConfirmDialog } from "@/components/ui/DynamicDeleteButton";
import { ProfileLocationFormField } from "@/components/Profile/ProfileLocationFormField";
import { useDeleteProfile, useEditProfile } from "@/services/Auth/auth.service";
import { useCreateProfilePic } from "@/services/profile-pic.service";
import { cn } from "@/lib/utils";
import { AccountAvatar, AccountPageTitle } from "./AccountShell";
import { accountKeys, useAccountMe, useUpdateAccountMe, type AccountMe } from "./account-api";

const INPUT =
  "h-[52px] w-full rounded-2xl border-[1.5px] border-wha-line bg-white px-4 text-[15px] text-wha-navy outline-none transition-colors placeholder:text-wha-muted focus:border-wha-blue focus-visible:ring-2 focus-visible:ring-wha-blue/30 disabled:bg-wha-page disabled:text-wha-muted aria-[invalid=true]:border-red-600";

const BTN_PRIMARY =
  "inline-flex h-[52px] items-center justify-center gap-2.5 self-start rounded-full bg-wha-navy px-[26px] text-[15px] font-bold text-white transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2";

const CARD = "rounded-[26px] border border-wha-line bg-white p-5 sm:p-7";

// ─── Photo ──────────────────────────────────────────────────────────────────

function PhotoCard({ name }: { name: string }) {
  const { data: session, update } = useSession();
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const { mutate, isPending } = useCreateProfilePic();

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const formData = new FormData();
    formData.append("file", file);
    mutate(formData, {
      onSuccess: async () => {
        // The session re-reads the picture from the database on refresh.
        await update();
        queryClient.invalidateQueries({ queryKey: accountKeys.me });
        toast.success("Profile photo updated");
      },
      onError: () => toast.error("Couldn't upload that photo. Please try another."),
    });
  };

  return (
    <div className={cn(CARD, "flex flex-wrap items-center gap-5")}>
      <span className="relative">
        <AccountAvatar name={name} image={session?.user?.image} size={88} className="text-2xl" />
        {isPending && (
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-white/70">
            <Loader2 className="h-6 w-6 animate-spin text-wha-blue" aria-label="Uploading" />
          </span>
        )}
      </span>
      <span className="flex min-w-[180px] flex-1 flex-col gap-1">
        <span className="font-display text-xl font-extrabold">Profile photo</span>
        <span className="text-sm text-wha-muted">
          JPG, PNG or WebP. Businesses see it next to your bookings.
        </span>
      </span>
      <input
        ref={input}
        id="profile-photo"
        type="file"
        className="sr-only"
        accept=".jpg, .jpeg, .png, .webp, image/jpeg, image/png, image/webp"
        onChange={onFile}
        tabIndex={-1}
        aria-hidden="true"
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={isPending}
        className="h-11 rounded-full border-[1.5px] border-wha-navy bg-white px-5 font-bold text-wha-navy disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wha-blue focus-visible:ring-offset-2">
        {isPending ? "Uploading…" : "Change photo"}
      </button>
    </div>
  );
}

// ─── Details (name, mobile) ─────────────────────────────────────────────────

const detailsSchema = z.object({
  first_name: z.string().trim().min(1, "Enter your first name").max(100),
  last_name: z.string().trim().max(100),
  phone_number: z
    .string()
    .trim()
    .max(20)
    .refine((v) => v === "" || /^[+()\d\s-]{6,20}$/.test(v), "Enter a valid phone number"),
});
type Details = z.infer<typeof detailsSchema>;

function splitName(name?: string) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  return { first: parts[0] ?? "", last: parts.slice(1).join(" ") };
}

function DetailsForm({ me, email }: { me: AccountMe; email: string }) {
  const save = useUpdateAccountMe();
  const fallback = splitName(me.name);
  const form = useForm<Details>({
    resolver: zodResolver(detailsSchema),
    defaultValues: {
      first_name: me.first_name ?? fallback.first,
      last_name: me.last_name ?? fallback.last,
      phone_number: me.phone_number ?? "",
    },
  });
  const { errors, isDirty, dirtyFields } = form.formState;

  const onSubmit = (values: Details) => {
    const body: Partial<Details> = {};
    (Object.keys(dirtyFields) as (keyof Details)[]).forEach((k) => {
      body[k] = values[k];
    });
    // The server rebuilds the full name from both parts, so send both
    // whenever either changes (older accounts may have no first/last saved).
    if (dirtyFields.first_name || dirtyFields.last_name) {
      body.first_name = values.first_name;
      body.last_name = values.last_name;
    }
    if (Object.keys(body).length === 0) return;
    save.mutate(body, {
      onSuccess: (data) => {
        form.reset({
          first_name: data.user.first_name ?? values.first_name,
          last_name: data.user.last_name ?? values.last_name,
          phone_number: data.user.phone_number ?? values.phone_number,
        });
        toast.success("Profile saved");
      },
      onError: (e) => toast.error(e.message),
    });
  };

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
      <div className="grid max-w-[680px] grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-bold">First name</span>
          <input
            {...form.register("first_name")}
            autoComplete="given-name"
            aria-invalid={!!errors.first_name}
            aria-describedby={errors.first_name ? "first_name-error" : undefined}
            className={INPUT}
          />
          {errors.first_name && (
            <span id="first_name-error" className="text-[13px] font-semibold text-red-700">
              {errors.first_name.message}
            </span>
          )}
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-bold">Last name</span>
          <input
            {...form.register("last_name")}
            autoComplete="family-name"
            className={INPUT}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-bold">Email</span>
          <input
            value={email}
            readOnly
            disabled
            type="email"
            aria-describedby="email-hint"
            className={INPUT}
          />
          <span id="email-hint" className="text-[13px] text-wha-muted">
            This is the email you sign in with.
          </span>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-bold">Mobile</span>
          <input
            {...form.register("phone_number")}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="0412 345 678"
            aria-invalid={!!errors.phone_number}
            aria-describedby={errors.phone_number ? "phone-error" : undefined}
            className={INPUT}
          />
          {errors.phone_number && (
            <span id="phone-error" className="text-[13px] font-semibold text-red-700">
              {errors.phone_number.message}
            </span>
          )}
        </label>
      </div>
      <button type="submit" disabled={!isDirty || save.isPending} className={BTN_PRIMARY}>
        {save.isPending ? "Saving…" : "Save changes"}
      </button>
    </form>
  );
}

// ─── Address ────────────────────────────────────────────────────────────────

const addressSchema = z.object({
  location: z.string().optional(),
  latitude: z.number().nullable().optional(),
  longitude: z.number().nullable().optional(),
});
type Address = z.infer<typeof addressSchema>;

function AddressForm({ location }: { location: string }) {
  const { update } = useSession();
  const queryClient = useQueryClient();
  const { mutate, isPending } = useEditProfile();
  const form = useForm<Address>({
    resolver: zodResolver(addressSchema),
    defaultValues: { location },
  });

  const onSubmit = (values: Address) => {
    const body: Record<string, unknown> = {};
    if (values.location) body.location = values.location;
    if (typeof values.latitude === "number") body.latitude = values.latitude;
    if (typeof values.longitude === "number") body.longitude = values.longitude;
    if (!body.location) {
      toast.error("Choose an address first");
      return;
    }
    mutate(body, {
      onSuccess: async () => {
        await update();
        queryClient.invalidateQueries({ queryKey: accountKeys.me });
        form.reset({ location: values.location });
        toast.success("Address saved");
      },
      onError: () => toast.error("Couldn't save your address. Please try again."),
    });
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="flex max-w-[680px] flex-col gap-4">
        <ProfileLocationFormField />
        <p className="m-0 text-[13px] text-wha-muted">
          We use it to show what&apos;s on near you.
        </p>
        <button
          type="submit"
          disabled={!form.formState.isDirty || isPending}
          className={BTN_PRIMARY}>
          {isPending ? "Saving…" : "Save address"}
        </button>
      </form>
    </Form>
  );
}

// ─── Delete account ─────────────────────────────────────────────────────────

function DeleteAccount() {
  const { data: session } = useSession();
  const { mutate, isPending } = useDeleteProfile();
  const [busy, setBusy] = useState(false);

  const onConfirm = () => {
    setBusy(true);
    mutate(
      { id: session?.user?.id ?? "" },
      {
        onSuccess: () => signOut({ callbackUrl: "/" }),
        onError: () => {
          setBusy(false);
          toast.error("Couldn't delete your account. Please try again.");
        },
      },
    );
  };

  return (
    <div className={cn(CARD, "flex flex-col gap-3")}>
      <h2 className="m-0 font-display text-xl font-extrabold">Delete account</h2>
      <p className="m-0 text-sm leading-relaxed text-wha-ink-2">
        This permanently deletes your WHA account and signs you out. It
        can&apos;t be undone.
      </p>
      <DeleteConfirmDialog
        onConfirm={onConfirm}
        text="your account"
        isPending={isPending || busy}
        header={
          <button
            type="button"
            className="h-11 self-start rounded-full border-[1.5px] border-red-200 bg-red-50 px-5 text-sm font-bold text-red-700 hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2">
            Delete my account
          </button>
        }
      />
    </div>
  );
}

// ─── Page ───────────────────────────────────────────────────────────────────

export default function AccountProfile() {
  const { data: session, status } = useSession();
  const { data: me, isLoading, isError, refetch } = useAccountMe();
  const name = me?.name || session?.user?.name || "";
  const email = me?.email || session?.user?.email || "";

  return (
    <section className="flex flex-col gap-5" aria-labelledby="profile-title">
      <AccountPageTitle id="profile-title">Profile</AccountPageTitle>

      <PhotoCard name={name} />

      <div className={cn(CARD, "flex flex-col gap-5")}>
        <h2 className="m-0 font-display text-xl font-extrabold">Your details</h2>
        {status === "loading" || isLoading ? (
          <div className="grid max-w-[680px] grid-cols-1 gap-4 sm:grid-cols-2" aria-busy="true" aria-label="Loading">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="h-[78px] animate-pulse rounded-2xl bg-wha-page" />
            ))}
          </div>
        ) : isError || !me ? (
          <p role="alert" className="m-0 text-wha-muted">
            We couldn&apos;t load your details.{" "}
            <button
              type="button"
              onClick={() => refetch()}
              className="font-bold text-wha-blue-dark underline underline-offset-2">
              Try again
            </button>
          </p>
        ) : (
          <DetailsForm key={me.id} me={me} email={email} />
        )}
      </div>

      <div className={cn(CARD, "flex flex-col gap-5")}>
        <h2 className="m-0 font-display text-xl font-extrabold">Address</h2>
        {status === "loading" || isLoading ? (
          <span className="h-[78px] max-w-[680px] animate-pulse rounded-2xl bg-wha-page" />
        ) : (
          <AddressForm
            key={me?.id ?? "session"}
            location={me?.location ?? session?.user?.location ?? ""}
          />
        )}
      </div>

      <DeleteAccount />
    </section>
  );
}
