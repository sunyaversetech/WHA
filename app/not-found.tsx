import Link from "next/link";
import { Search } from "lucide-react";

export default function NotFound() {
  return (
    <div
      style={{
        minHeight: "70vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        padding: "80px 24px",
      }}>
      <div
        style={{
          width: 64,
          height: 64,
          borderRadius: 20,
          background: "var(--muted)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          marginBottom: 20,
        }}>
        <Search size={28} color="var(--muted-foreground)" />
      </div>
      <h1 style={{ fontSize: 28, fontWeight: 700, color: "var(--foreground)", margin: 0 }}>
        Page not found
      </h1>
      <p style={{ marginTop: 10, maxWidth: 420, color: "var(--muted-foreground)", fontSize: 15 }}>
        We couldn&apos;t find the page you&apos;re looking for. It may have been moved, removed, or
        never existed.
      </p>

      <div
        style={{
          marginTop: 28,
          display: "flex",
          flexWrap: "wrap",
          gap: 10,
          justifyContent: "center",
        }}>
        <Link href="/" className="btn-primary">
          Browse events &amp; businesses
        </Link>
        <Link href="/deals" className="btn-secondary">
          Deals
        </Link>
        <Link href="/blog" className="btn-ghost">
          Blog
        </Link>
      </div>
    </div>
  );
}
