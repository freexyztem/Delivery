import {
  SIMBOLO,
  convertir,
  formatearImporte,
  useMoneda,
} from "../Services/moneda";


interface DineroProps {
  // Importe en dólares, como lo guarda el sistema.
  usd: number | string;

  // Lempiras por dólar del viaje del importe.
  cambio: number | string;

  // Muestra la sigla (USD / HNL) junto al importe.
  sigla?: boolean;
}


// Importe en la moneda del usuario. Al tocarlo se abre la
// configuración de moneda del perfil.
export default function Dinero({
  usd,
  cambio,
  sigla = false,
}: DineroProps) {

  const { moneda, abrirConfiguracion } = useMoneda();

  const valor = convertir(usd, moneda, cambio);

  return (
    <button
      type="button"
      className="dinero"
      title="Cambiar moneda"
      onClick={abrirConfiguracion}
    >
      {SIMBOLO[moneda]} {formatearImporte(valor)}
      {sigla && <small> {moneda}</small>}
    </button>
  );
}
