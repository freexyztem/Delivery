// ============================================================
// ETAPAS DEL ENVÍO
// ============================================================
//
// El orden es el del progreso: cada punto lleno es una etapa
// completada. Debe coincidir con Envio.EstadoEntrega del backend.

export const ETAPAS = [
  { estado: "PENDIENTE", texto: "pedido recibido" },
  { estado: "EMPACANDO", texto: "empacando en USA" },
  { estado: "ENVIADO", texto: "enviando a Honduras" },
  { estado: "RECIBIDO", texto: "recibido en Honduras" },
  { estado: "ENTREGANDO", texto: "entregando" },
  { estado: "ENTREGADO", texto: "Entregado!" },
];


export function etapaDe(estado: string) {

  const indice = ETAPAS.findIndex((etapa) => etapa.estado === estado);

  return indice === -1 ? 0 : indice;
}


const MESES = [
  "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
  "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
];


// "2026-09-28" -> "SEP/28/2026" (sin pasar por zonas horarias)
export function formatearFecha(fecha: string) {

  const [anio, mes, dia] = fecha.split("-");

  return `${MESES[Number(mes) - 1]}/${dia}/${anio}`;
}
