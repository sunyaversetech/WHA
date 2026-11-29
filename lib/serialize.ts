// React Query's HydrationBoundary embeds query data straight into the
// server-rendered payload handed to a Client Component — which requires
// plain objects. A Mongoose .lean() doc still carries ObjectId instances
// (for _id and populated refs), so it needs a JSON round-trip first.
export function toPlainObject<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}
