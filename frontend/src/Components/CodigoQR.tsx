import { useMemo } from "react";
import QRCode from "qrcode";


// Zona en blanco alrededor del QR, en módulos (el estándar pide 4;
// con 2 se lee bien y deja más tamaño al código en 1 pulgada).
const MARGEN = 2;


// QR vectorial. Ocupa todo el espacio de su contenedor, margen incluido.
export default function CodigoQR({ texto }: { texto: string }) {

  const { lado, trazo } = useMemo(() => {

    const qr = QRCode.create(texto, { errorCorrectionLevel: "M" });
    const n = qr.modules.size;
    const celdas: string[] = [];

    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (qr.modules.data[y * n + x]) {
          celdas.push(`M${x + MARGEN} ${y + MARGEN}h1v1h-1z`);
        }
      }
    }

    return { lado: n + MARGEN * 2, trazo: celdas.join("") };

  }, [texto]);

  return (
    <svg
      viewBox={`0 0 ${lado} ${lado}`}
      role="img"
      aria-label={`Código QR de ${texto}`}
      shapeRendering="crispEdges"
    >
      <rect width={lado} height={lado} fill="#fff" />
      <path d={trazo} fill="#000" />
    </svg>
  );
}
