// Iconos de línea de las acciones de cada producto. Se dibujan con
// el color del texto (currentColor).

export type TipoIconoAccion =
  | "editar"
  | "rechazar"
  | "desactivar"
  | "activar"
  | "qr"
  | "eliminar";

const TRAZOS: Record<TipoIconoAccion, string[]> = {
  // Lápiz
  editar: [
    "M4 20h4L19 9l-4-4L4 16v4z",
    "M13.500 6.500l4 4",
  ],
  // Círculo tachado
  rechazar: [
    "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
    "M5.600 5.600l12.800 12.800",
  ],
  // Ojo tachado
  desactivar: [
    "M2 12s3.500-7 10-7 10 7 10 7-3.500 7-10 7S2 12 2 12z",
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    "M4 20L20 4",
  ],
  // Ojo
  activar: [
    "M2 12s3.500-7 10-7 10 7 10 7-3.500 7-10 7S2 12 2 12z",
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  ],
  // Código QR
  qr: [
    "M4 4h6v6H4z",
    "M14 4h6v6h-6z",
    "M4 14h6v6H4z",
    "M14 14h2v2h-2z",
    "M18 14h2v2h-2z",
    "M14 18h2v2h-2z",
    "M18 18h2v2h-2z",
  ],
  // Papelera
  eliminar: [
    "M4 7h16",
    "M9 7V4h6v3",
    "M6 7l1 13h10l1-13",
    "M10 11v5",
    "M14 11v5",
  ],
};


interface IconoAccionProps {
  tipo: TipoIconoAccion;
  // Nombre de la acción: se ve al pasar el mouse y lo leen los lectores.
  texto: string;
  onClick: () => void;
  disabled?: boolean;
  peligro?: boolean;
  activo?: boolean;
}


export default function IconoAccion({
  tipo,
  texto,
  onClick,
  disabled,
  peligro,
  activo,
}: IconoAccionProps) {

  return (
    <button
      type="button"
      className={`boton-icono${peligro ? " peligro" : ""}${activo ? " activo" : ""}`}
      aria-label={texto}
      data-tip={texto}
      title={texto}
      disabled={disabled}
      onClick={onClick}
    >
      <svg
        width="20"
        height="20"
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
    </button>
  );
}
