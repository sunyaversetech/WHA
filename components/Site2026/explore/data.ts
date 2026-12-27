"use client";

import { useSearchParams } from "next/navigation";
import { useFetcher } from "@/lib/generic.service";
import { eventsQueryKey } from "@/lib/queries/events-query";
import { businessQueryKey } from "@/lib/queries/business-query";
import { dealsQueryKey } from "@/lib/queries/deals-query";
import type { ApiResponseType } from "@/services/apitypes";

// The same three list requests the old listing pages made (same URLs, same
// React Query keys — so the server prefetch in app/search, app/events and
// app/deals still hydrates them), with two additions Explore needs: an
// `enabled` switch, and an optional category override (the filters drawer
// lists categories from the unfiltered list).

function useParam() {
  const p = useSearchParams();
  return (k: string) => p.get(k) || "";
}

export function useExploreEvents(enabled = true, override?: { category?: string }) {
  const get = useParam();
  const q = {
    category: override?.category ?? get("category"),
    search: get("search"),
    city: get("city"),
    community: get("community"),
    from: get("from"),
    to: get("to"),
    lat: get("lat"),
    lng: get("lng"),
    radius: get("radius"),
  };
  return useFetcher<ApiResponseType<any[]>>(
    eventsQueryKey(q),
    null,
    `/api/event/getallevent?category=${q.category}&search=${q.search}&city=${q.city}&community=${q.community}&from=${q.from}&to=${q.to}&lat=${q.lat}&lng=${q.lng}&radius=${q.radius}`,
    enabled,
  );
}

export function useExploreBusinesses(enabled = true, override?: { category?: string }) {
  const get = useParam();
  const q = {
    category: override?.category ?? get("category"),
    search: get("search"),
    service: get("service"),
    city: get("city"),
    community: get("community"),
    lat: get("lat"),
    lng: get("lng"),
    radius: get("radius"),
    swLat: get("swLat"),
    swLng: get("swLng"),
    neLat: get("neLat"),
    neLng: get("neLng"),
  };
  return useFetcher<ApiResponseType<any[]>>(
    businessQueryKey(q),
    null,
    `/api/business?category=${q.category}&search=${q.search}&service=${q.service}&city=${q.city}&community=${q.community}&lat=${q.lat}&lng=${q.lng}&radius=${q.radius}&swLat=${q.swLat}&swLng=${q.swLng}&neLat=${q.neLat}&neLng=${q.neLng}`,
    enabled,
  );
}

export function useExploreDeals(enabled = true, override?: { category?: string }) {
  const get = useParam();
  const q = {
    category: override?.category ?? get("category"),
    search: get("search"),
    from: get("from"),
    to: get("to"),
    city: get("city"),
  };
  return useFetcher<ApiResponseType<any[]>>(
    dealsQueryKey(q),
    null,
    `/api/deals/get-all?category=${q.category}&search=${q.search}&from=${q.from}&to=${q.to}&city=${q.city}`,
    enabled,
  );
}
