import Link from "next/link";

export default function NotFound() {
  return (
    <div style={{ textAlign: "center", padding: "4rem 2rem", color: "#e2e8f0" }}>
      <h1 style={{ fontSize: "2rem", marginBottom: "1rem" }}>404 - Page Not Found</h1>
      <p style={{ marginBottom: "1.5rem" }}>The requested page does not exist.</p>
      <Link href="/" style={{ color: "#e8cf7a", textDecoration: "underline" }}>
        Return to WattWatch Dashboard
      </Link>
    </div>
  );
}
