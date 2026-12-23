import { ImageResponse } from "next/og";

export const alt = "Agendador — agenda para clínicas";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Link preview (WhatsApp/Instagram) of the landing and of every page that has no image of its own.
export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 80, background: "#0f766e", color: "#fff" }}>
        <div style={{ fontSize: 40, fontWeight: 700, color: "#5eead4" }}>Agendador</div>
        <div style={{ fontSize: 72, fontWeight: 700, marginTop: 24, lineHeight: 1.1 }}>A agenda da sua clínica, simples de usar.</div>
        <div style={{ fontSize: 32, marginTop: 32, opacity: 0.9 }}>Agenda por profissional, clientes e agendamento online.</div>
      </div>
    ),
    size,
  );
}
