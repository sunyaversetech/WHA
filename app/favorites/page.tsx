import { redirect } from "next/navigation";

// The old favourites page was never finished; saved items live in the
// account now.
export const metadata = {
  robots: { index: false, follow: false },
};

export default function FavoritesRedirect() {
  redirect("/dashboard/favorite");
}
