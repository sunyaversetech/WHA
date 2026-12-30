import Link from "next/link";
import AuthShell from "./AuthShell";
import { ADD_BUSINESS_PATH, withNext } from "@/lib/safe-next";
import { FREE_BUSINESS_LIMIT } from "@/lib/business-plan";

// What a signed-out visitor sees at /auth/business/signup. A business is not
// a separate login: you make a personal WHA account, then add your business
// from it. (A signed-in visitor never sees this; SessionWrapper sends them
// straight to the add-a-business form.)

const STEPS = [
  {
    title: "Create your WHA account",
    body: "One account for everything: booking, tickets and running your business.",
  },
  {
    title: "Add your business",
    body: "Tell us its name, category, address, opening hours and add a few photos.",
  },
  {
    title: "We review it, then you're live",
    body: "Once approved, customers can find and book you on WHA.",
  },
];

export default function BusinessAccountFirst() {
  return (
    <AuthShell
      heading="List your business on WHA"
      subheading="Businesses are added from a personal WHA account. Sign up or log in first, then add your business."
      backHref="/for-businesses">
      <ol className="m-0 mb-8 flex list-none flex-col gap-5 p-0">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex items-start gap-4">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[15px] font-bold text-primary">
              {i + 1}
            </span>
            <span className="flex flex-col gap-1">
              <span className="text-base font-bold text-slate-900">{s.title}</span>
              <span className="text-sm leading-relaxed text-slate-500">{s.body}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="flex flex-col gap-3">
        <Link
          href={withNext("/auth/user/signup", ADD_BUSINESS_PATH)}
          className="flex h-12 items-center justify-center rounded-[10px] bg-primary px-4 text-base font-semibold text-white hover:text-white">
          Create an account
        </Link>
        <Link
          href={withNext("/auth/user/login", ADD_BUSINESS_PATH)}
          className="flex h-12 items-center justify-center rounded-[10px] border-[1.5px] border-slate-200 px-4 text-base font-semibold text-slate-900 hover:text-slate-900">
          I already have an account
        </Link>
      </div>
      <p className="mt-6 text-sm leading-relaxed text-slate-500">
        The free plan includes up to {FREE_BUSINESS_LIMIT} businesses per account.
      </p>
    </AuthShell>
  );
}
