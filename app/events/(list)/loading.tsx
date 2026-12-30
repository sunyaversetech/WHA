import ExplorePageSkeleton from "@/components/Site2026/explore/ExploreSkeleton";

// Shown while this list page is fetched on a navigation. It lives in the
// (list) route group so it never wraps the sibling [id] route.
export default function Loading() {
  return <ExplorePageSkeleton />;
}
