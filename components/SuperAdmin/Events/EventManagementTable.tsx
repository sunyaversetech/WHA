"use client";

import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ExternalLink, Trash2 } from "lucide-react";
import { EventType } from "@/services/event.service";
import {
  useSponsorEvent,
  useSuperAdminDeleteEvent,
} from "@/services/super-admin.service";
import { DeleteConfirmDialog } from "@/components/ui/DynamicDeleteButton";
import { EVENTS_KEY } from "../console/api";
import { businessCity, shortDate } from "../console/format";
import { Btn, EmptyState, Pill, Table, Td, Th, THead, Tr, WhoCell, focusRing } from "../console/ui";
import { cn } from "@/lib/utils";

export function eventPrice(event: EventType): string {
  if (event.price_category === "paid") {
    const p = event.options?.[0]?.price;
    return p ? `A$${p}` : "Paid";
  }
  if (event.price_category === "external") return "External tickets";
  return "Free";
}

export function eventEnded(event: EventType): boolean {
  const end = event.dateRange?.to || event.dateRange?.from;
  return !!end && new Date(end).getTime() < Date.now() - 24 * 3600 * 1000;
}

const EventManagementTable = ({ data }: { data: EventType[] }) => {
  const { mutate, isPending: deleting } = useSuperAdminDeleteEvent();
  const { mutate: sponsorEvent } = useSponsorEvent();
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: EVENTS_KEY });

  const handleDeleteEvent = (id: string) => {
    mutate(
      { id },
      {
        onSuccess: () => {
          toast.success("Event deleted successfully");
          refresh();
        },
        onError: (error: any) => {
          toast.error(error.response?.data?.message || "Failed to delete event");
        },
      },
    );
  };

  const handleSponsor = (id: string, currentStatus: boolean) => {
    sponsorEvent(
      { id, sponser: !currentStatus },
      {
        onSuccess: () => {
          toast.success(currentStatus ? "Event is not sponsored" : "Event is sponsored");
          refresh();
        },
        onError: () => toast.error("Action failed"),
      },
    );
  };

  return (
    <>
      <Table>
        <THead>
          <Th first>Event</Th>
          <Th>Organiser</Th>
          <Th>Date</Th>
          <Th>Price</Th>
          <Th>City</Th>
          <Th>Status</Th>
          <Th>
            <span className="sr-only">Actions</span>
          </Th>
        </THead>
        <tbody>
          {data.map((event) => (
            <Tr key={event._id}>
              <Td first>
                <WhoCell name={event.title} sub={event.category || event.category_name} src={event.image} square />
              </Td>
              <Td>
                <span className="flex flex-col">
                  <span className="font-semibold text-wha-navy">{event.user?.business_name || event.host_name || "—"}</span>
                  {event.user?.name ? <span className="text-xs text-wha-muted">{event.user.name}</span> : null}
                </span>
              </Td>
              <Td>{shortDate(event.dateRange?.from)}</Td>
              <Td>{eventPrice(event)}</Td>
              <Td>{businessCity({ city: event.city })}</Td>
              <Td>
                <span className="flex gap-1.5">
                  {event.archived ? (
                    <Pill tone="grey">Archived</Pill>
                  ) : eventEnded(event) ? (
                    <Pill tone="grey">Ended</Pill>
                  ) : (
                    <Pill tone="blue">Upcoming</Pill>
                  )}
                  {event.isSponsor ? <Pill tone="amber">Sponsored</Pill> : null}
                </span>
              </Td>
              <Td last right>
                <span className="flex items-center justify-end gap-2">
                  <a
                    href={`/events/${event.slug || event._id}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`View ${event.title} (opens in a new tab)`}
                    className={cn(
                      "flex h-[34px] w-[34px] items-center justify-center rounded-full bg-[#F2F5FA] text-wha-navy hover:bg-wha-ice",
                      focusRing,
                    )}>
                    <ExternalLink aria-hidden="true" size={15} />
                  </a>
                  <Btn
                    size="sm"
                    onClick={() => handleSponsor(event._id ?? "", event.isSponsor)}
                    aria-label={`${event.isSponsor ? "Remove sponsorship from" : "Sponsor"} ${event.title}`}>
                    {event.isSponsor ? "Unsponsor" : "Sponsor"}
                  </Btn>
                  <DeleteConfirmDialog
                    onConfirm={() => handleDeleteEvent(event._id)}
                    text={event.title}
                    isPending={deleting}
                    header={
                      <button
                        type="button"
                        aria-label={`Delete ${event.title}`}
                        className={cn(
                          "flex h-[34px] w-[34px] items-center justify-center rounded-full bg-[#FEF3F2] text-[#B42318] hover:bg-[#FEE4E2]",
                          focusRing,
                        )}>
                        <Trash2 aria-hidden="true" size={15} />
                      </button>
                    }
                  />
                </span>
              </Td>
            </Tr>
          ))}
        </tbody>
      </Table>
      {data.length === 0 ? <EmptyState>No events here.</EmptyState> : null}
    </>
  );
};

export default EventManagementTable;
