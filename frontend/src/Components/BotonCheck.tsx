// Botón de check (✓) de un producto: lleno cuando está marcado.
export default function BotonCheck({
  marcado,
  etiqueta,
  deshabilitado = false,
  onCambiar,
}: {
  marcado: boolean;
  etiqueta: string;
  deshabilitado?: boolean;
  onCambiar: (marcado: boolean) => void;
}) {

  return (
    <button
      type="button"
      className={marcado ? "boton-check marcado" : "boton-check"}
      role="checkbox"
      aria-checked={marcado}
      aria-label={etiqueta}
      title={marcado ? "Quitar la marca" : "Marcar"}
      disabled={deshabilitado}
      onClick={() => onCambiar(!marcado)}
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M5 12.500l4.500 4.500L19 7.500" />
      </svg>
    </button>
  );
}
