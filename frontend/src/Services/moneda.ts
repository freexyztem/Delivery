import { createContext, useContext } from "react";

import type { Moneda } from "./api";


// Moneda elegida por el usuario y forma de abrir su configuración.
// Cualquier importe de la aplicación lo lee desde aquí.
export interface MonedaContexto {
  moneda: Moneda;
  abrirConfiguracion: () => void;
}


export const MonedaContext = createContext<MonedaContexto>({
  moneda: "USD",
  abrirConfiguracion: () => {},
});


export function useMoneda() {
  return useContext(MonedaContext);
}


// Convierte un importe en dólares a la moneda elegida.
// `cambio` son los lempiras por dólar del viaje al que pertenece.
export function convertir(
  usd: number | string,
  moneda: Moneda,
  cambio: number | string
): number {

  const valor = Number(usd);

  return moneda === "HNL" ? valor * Number(cambio) : valor;
}


export function formatearImporte(valor: number): string {

  return valor.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}


export const SIMBOLO: Record<Moneda, string> = {
  USD: "$",
  HNL: "L",
};
