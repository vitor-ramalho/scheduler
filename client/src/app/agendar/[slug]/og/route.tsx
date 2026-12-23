import { ImageResponse } from "next/og";
import { brandColors } from "@/lib/booking-format";

// Link preview (WhatsApp/Instagram) of a booking page whose business has no logo: its name on its brand color.
// Plain route (not opengraph-image.tsx) so a logo, when set, still wins in the page metadata.
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let name = "Agendamento online";
  let color: string | null = null;
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000"}/api/public/booking/${encodeURIComponent(slug)}`, { next: { revalidate: 60 } });
    if (res.ok) ({ name, color } = (await res.json()) as { name: string; color: string | null });
  } catch {
    // API down: generic card
  }
  const { bg, fg } = brandColors(color);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 80, background: bg, color: fg }}>
        <div style={{ fontSize: 84, fontWeight: 700, lineHeight: 1.1 }}>{name}</div>
        <div style={{ fontSize: 40, marginTop: 32, opacity: 0.9 }}>Escolha o serviço e o horário. Agende online.</div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
