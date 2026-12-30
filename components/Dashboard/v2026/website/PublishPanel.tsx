"use client";
// Putting the website online, its addresses, and connecting the business's own domain.
import { useState, useSyncExternalStore } from "react";
import { Check, Copy, ExternalLink, Globe, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Btn, Notice, Pill } from "../ui";
import { useCheckDomain, useConnectDomain, useRemoveDomain, type SiteView } from "../api";
import { inputClass } from "./fields";

const noSubscribe = () => () => {};

/** In development the free address is <slug>.localhost on the same port. */
function useFreeUrl(view: SiteView): string | null {
  return useSyncExternalStore(
    noSubscribe,
    () => {
      const { hostname, port, protocol } = window.location;
      if (hostname === "localhost" || hostname === "127.0.0.1") return `${protocol}//${view.slug}.localhost${port ? `:${port}` : ""}`;
      return view.free_url;
    },
    () => view.free_url,
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Copy ${label}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          window.setTimeout(() => setDone(false), 1500);
        } catch {
          toast.error("Couldn't copy. Select the text and copy it yourself.");
        }
      }}
      className="grid size-8 shrink-0 place-items-center rounded-full text-wha-navy hover:bg-[#F1F4FA]">
      {done ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
    </button>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-[#EDF0F6] pt-5 first:border-t-0 first:pt-0">
      <h3 className="m-0 font-display text-[15px] font-bold text-wha-navy">{title}</h3>
      {children}
    </section>
  );
}

export default function PublishPanel({
  view,
  dirty,
  publishing,
  onPublish,
  onUnpublish,
}: {
  view: SiteView;
  dirty: boolean;
  publishing: boolean;
  onPublish: () => void;
  onUnpublish: () => void;
}) {
  const connect = useConnectDomain();
  const check = useCheckDomain();
  const remove = useRemoveDomain();
  const [domain, setDomain] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const freeUrl = useFreeUrl(view);
  const d = view.domain;
  const onError = (e: Error) => toast.error(e.message);

  return (
    <div className="flex flex-col gap-6">
      <Block title="Status">
        <div className="flex flex-wrap items-center gap-2">
          {view.published ? <Pill tone="green">Online</Pill> : <Pill tone="neutral">Not published</Pill>}
          {view.published && (dirty || view.unpublished_changes) ? <Pill tone="amber">Changes not published</Pill> : null}
        </div>
        {!view.live ? (
          <Notice tone="amber">Your business needs to be live on WHA before its website can go online. You can still build and preview it.</Notice>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Btn variant="primary" disabled={!view.live || publishing} onClick={onPublish}>
            {publishing ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Globe size={16} aria-hidden="true" />}
            {view.published ? "Publish changes" : "Publish website"}
          </Btn>
          {view.published ? (
            <Btn variant="ghost" disabled={publishing} onClick={onUnpublish}>
              Take offline
            </Btn>
          ) : null}
        </div>
        {view.published_at ? <p className="m-0 text-xs text-wha-muted">Last published {new Date(view.published_at).toLocaleString("en-AU")}</p> : null}
      </Block>

      <Block title="Your free address">
        {freeUrl ? (
          <div className="flex items-center gap-2 rounded-xl border border-wha-line px-3 py-2">
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-wha-navy">{freeUrl.replace(/^https?:\/\//, "")}</span>
            <CopyButton value={freeUrl} label="address" />
            {view.published ? (
              <a href={freeUrl} target="_blank" rel="noopener noreferrer" aria-label="Open website in a new tab" className="grid size-8 place-items-center rounded-full text-wha-navy hover:bg-[#F1F4FA]">
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            ) : null}
          </div>
        ) : (
          <p className="m-0 text-sm text-wha-muted">Your business&apos;s web address can&apos;t be used as a free address. Connect your own domain below.</p>
        )}
        {!view.published ? <p className="m-0 text-xs text-wha-muted">Visitors can open it once you publish.</p> : null}
      </Block>

      <Block title="Your own domain">
        {!view.domains_enabled ? (
          <Notice tone="blue">Connecting your own domain isn&apos;t switched on yet. Your free address works in the meantime.</Notice>
        ) : !d ? (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!domain.trim()) return;
              connect.mutate(domain.trim(), {
                onSuccess: () => {
                  setDomain("");
                  toast.success("Domain added. Now add the records below where you bought it.");
                },
                onError,
              });
            }}>
            <p className="m-0 text-sm leading-6 text-wha-muted">
              Already own a domain like <span className="font-semibold text-wha-navy">yourbusiness.com.au</span>? Connect it and your website shows there instead. You keep paying for the domain where you bought it.
            </p>
            <label className="flex flex-col gap-1.5">
              <span className="sr-only">Your domain</span>
              <input
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="yourbusiness.com.au"
                inputMode="url"
                autoCapitalize="none"
                spellCheck={false}
                className={inputClass}
              />
            </label>
            <Btn type="submit" variant="primary" disabled={connect.isPending || !domain.trim()} className="self-start">
              {connect.isPending ? "Connecting…" : "Connect domain"}
            </Btn>
          </form>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-wha-navy">{d.name}</span>
              {d.status === "active" ? <Pill tone="green">Connected</Pill> : <Pill tone="amber">Waiting for DNS</Pill>}
            </div>
            {d.status === "active" ? (
              <Notice tone="green">
                Your website is at{" "}
                <a href={`https://${d.name}`} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
                  {d.name}
                </a>
                . HTTPS is set up for you.
              </Notice>
            ) : (
              <>
                <p className="m-0 text-sm leading-6 text-wha-muted">
                  Sign in where you bought your domain (for example GoDaddy, Crazy Domains or VentraIP), open its DNS settings, and add these records. Remove any other A record for the same name.
                </p>
                <div className="overflow-x-auto rounded-xl border border-wha-line">
                  <table className="w-full min-w-[420px] border-collapse text-left text-[13px]">
                    <thead className="bg-[#F7F9FE] text-xs text-wha-muted">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Type</th>
                        <th className="px-3 py-2 font-semibold">Name</th>
                        <th className="px-3 py-2 font-semibold">Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.records.map((r, i) => (
                        <tr key={i} className="border-t border-[#EDF0F6] align-middle">
                          <td className="px-3 py-2 font-semibold text-wha-navy">{r.type}</td>
                          <td className="px-3 py-2 font-mono text-wha-navy">{r.name}</td>
                          <td className="px-3 py-2">
                            <span className="flex items-center gap-1">
                              <span className="min-w-0 flex-1 font-mono break-all text-wha-navy">{r.value}</span>
                              <CopyButton value={r.value} label={`${r.type} value`} />
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {d.problem ? <p className="m-0 text-xs leading-5 text-[#7A4B00]">{d.problem}</p> : null}
                <p className="m-0 text-xs text-wha-muted">DNS changes usually show up within an hour, but can take up to 48 hours.</p>
              </>
            )}
            <div className="flex flex-wrap gap-2">
              {d.status !== "active" ? (
                <Btn variant="primary" disabled={check.isPending} onClick={() => check.mutate(undefined, { onError })}>
                  {check.isPending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <RefreshCw size={16} aria-hidden="true" />}
                  Check again
                </Btn>
              ) : null}
              {confirmRemove ? (
                <>
                  <Btn
                    variant="danger"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(undefined, { onSuccess: () => setConfirmRemove(false), onError })}>
                    {remove.isPending ? "Removing…" : `Yes, remove ${d.name}`}
                  </Btn>
                  <Btn variant="ghost" onClick={() => setConfirmRemove(false)}>
                    Keep it
                  </Btn>
                </>
              ) : (
                <Btn variant="ghost" onClick={() => setConfirmRemove(true)}>
                  Remove domain
                </Btn>
              )}
            </div>
            {d.checked_at ? <p className="m-0 text-xs text-wha-muted">Last checked {new Date(d.checked_at).toLocaleString("en-AU")}</p> : null}
          </div>
        )}
      </Block>
    </div>
  );
}
