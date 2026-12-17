// Iconos vectoriales de línea para cada categoría. Se dibujan con
// el color del texto (currentColor), así que sirven en cualquier fondo.

const TRAZOS: Record<string, string[]> = {
  CALZADO: [
    "M3 17h18v2H3z",
    "M3 17v-4c0-1 .5-2 1.500-2.500L8 9l2 2.500 3-1.500c2 1 3 3 6 3.500 1.200.200 2 1 2 2.500v1.500",
    "M10 11.500l1-1.500M13 10.500l1-1.500",
  ],
  ROPA: [
    "M8.500 4 3 7l2 4.500 3-1.200V20h8v-9.700l3 1.200L21 7l-5.500-3c-.5 1.500-1.800 2.300-3.500 2.300S9 5.500 8.500 4z",
  ],
  ELECTRONICO: [
    "M5 5h14a1 1 0 0 1 1 1v9H4V6a1 1 0 0 1 1-1z",
    "M2 19h20",
    "M9 17h6",
  ],
  ACCESORIOS: [
    "M2.500 13.500a3.500 3.500 0 1 0 7 0 3.500 3.500 0 0 0-7 0z",
    "M14.500 13.500a3.500 3.500 0 1 0 7 0 3.500 3.500 0 0 0-7 0z",
    "M9.500 13h5",
    "M3 13l1.500-6M21 13l-1.500-6",
  ],
  BELLEZA: [
    "M9.500 3h5v4h-5z",
    "M7.500 7h9v3.500a2 2 0 0 1-.600 1.400L15 13v8H9v-8l-.900-1.100A2 2 0 0 1 7.500 10.500z",
    "M9 16.500h6",
  ],
  JUGUETES: [
    "M3.500 13.500h7v7h-7z",
    "M13.500 13.500h7v7h-7z",
    "M8.500 4.500h7v7h-7z",
  ],
  HOGAR: [
    "M3 11l9-8 9 8",
    "M5 9.500V20h14V9.500",
    "M10 20v-6h4v6",
  ],
  LIBROS: [
    "M4 5.500A2.500 2.500 0 0 1 6.500 3H19v14H6.500A2.500 2.500 0 0 0 4 19.500z",
    "M4 19.500A2.500 2.500 0 0 0 6.500 22H19v-5",
    "M8.500 7H15",
  ],
  DEPORTES: [
    "M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0z",
    "M3 12h18",
    "M12 3c3.500 3.500 3.500 14.500 0 18",
    "M12 3c-3.500 3.500-3.500 14.500 0 18",
  ],
  OTROS: [
    "M3 7l9-4 9 4v10l-9 4-9-4z",
    "M3 7l9 4 9-4",
    "M12 11v10",
  ],
};


interface IconoCategoriaProps {
  categoria: string;
  tamano?: number;
}


export default function IconoCategoria({
  categoria,
  tamano = 28,
}: IconoCategoriaProps) {

  const trazos = TRAZOS[categoria] ?? TRAZOS.OTROS;

  return (
    <svg
      width={tamano}
      height={tamano}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {trazos.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
