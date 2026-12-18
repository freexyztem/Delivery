// Iconos de línea de las pestañas del panel del administrador.
// Se dibujan con el color del texto (currentColor).

export type TipoIconoPestana = "productos" | "viajes" | "mensajes" | "usuarios" | "cambios";

const TRAZOS: Record<TipoIconoPestana, string[]> = {
  // Caja
  productos: [
    "M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z",
    "M3 7.5l9 4.5 9-4.5",
    "M12 12v9",
    "M7.5 5.2l9 4.6",
  ],
  // Avión
  viajes: [
    "M21 3 3 10.5l6.5 2.5L12 20l2.200-5.500L21 3z",
    "M9.500 13 21 3",
  ],
  // Correo
  mensajes: [
    "M3 5.500h18v13H3z",
    "M3 6.500l9 7 9-7",
  ],
  // Hoja con líneas
  cambios: [
    "M6 3h9l4 4v14H6z",
    "M15 3v4h4",
    "M9 12h7",
    "M9 15.500h7",
    "M9 19h4",
  ],
  // Persona: cabeza y hombros
  usuarios: [
    "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
    "M4 21v-1.500a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6V21",
  ],
};


export default function IconoPestana({
  tipo,
  tamano = 28,
}: {
  tipo: TipoIconoPestana;
  tamano?: number;
}) {

  return (
    <svg
      width={tamano}
      height={tamano}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {TRAZOS[tipo].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
