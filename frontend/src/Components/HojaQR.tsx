import { useEffect } from "react";
import { createPortal } from "react-dom";

import CodigoQR from "./CodigoQR";


// Hoja carta (8.5 x 11 in) con márgenes de 0.25 in. Cada etiqueta mide
// 1 in de ancho: el QR de 1 x 1 in y debajo el SKU en 1 x 0.5 in.
// Caben 8 columnas x 7 filas = 56 etiquetas por hoja.
const COLUMNAS = 8;
const FILAS = 7;
export const POR_HOJA = COLUMNAS * FILAS;


export interface Etiqueta {
  sku: string;
}


interface HojaQRProps {
  etiquetas: Etiqueta[];
  onTerminar: () => void;
}


// Dibuja las hojas fuera de la pantalla y abre el cuadro de impresión
// del navegador, donde se elige la impresora (también las de Wi-Fi).
export default function HojaQR({ etiquetas, onTerminar }: HojaQRProps) {

  useEffect(() => {

    window.addEventListener("afterprint", onTerminar);

    const espera = window.setTimeout(() => window.print(), 150);

    return () => {
      window.clearTimeout(espera);
      window.removeEventListener("afterprint", onTerminar);
    };

  }, [onTerminar]);


  const hojas: Etiqueta[][] = [];

  for (let i = 0; i < etiquetas.length; i += POR_HOJA) {
    hojas.push(etiquetas.slice(i, i + POR_HOJA));
  }


  return createPortal(
    <div id="hoja-qr" aria-hidden="true">
      {hojas.map((hoja, indice) => (
        <div key={indice} className="hoja-pagina">
          {hoja.map((etiqueta) => (
            <div key={etiqueta.sku} className="etiqueta-qr">
              <CodigoQR texto={etiqueta.sku} />
              <span>
                <b>{etiqueta.sku.split("-")[0]}</b>
                <b>{etiqueta.sku.split("-").slice(1).join("-")}</b>
              </span>
            </div>
          ))}
        </div>
      ))}
    </div>,
    document.body
  );
}
