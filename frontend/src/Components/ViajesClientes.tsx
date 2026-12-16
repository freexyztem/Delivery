import { useEffect, useState } from "react";

import {
  obtenerEnvios,
  obtenerViajes,
  obtenerProductos,
  type Envio,
  type Viaje,
  type Producto,
} from "../Services/api";
import Cargando from "./Cargando";


// ============================================================
// ETAPAS DEL ENVÍO
// ============================================================
//
// El orden es el del progreso: cada punto lleno es una etapa
// completada. Debe coincidir con Envio.EstadoEntrega del backend.

const ETAPAS = [
  { estado: "PENDIENTE", texto: "pedido recibido" },
  { estado: "EMPACANDO", texto: "empacando en USA" },
  { estado: "ENVIADO", texto: "enviando a Honduras" },
  { estado: "RECIBIDO", texto: "recibido en Honduras" },
  { estado: "ENTREGANDO", texto: "entregando" },
  { estado: "ENTREGADO", texto: "Entregado!" },
];


function etapaDe(estado: string) {

  const indice = ETAPAS.findIndex((etapa) => etapa.estado === estado);

  return indice === -1 ? 0 : indice;
}


// ============================================================
// FORMATOS
// ============================================================

const MESES = [
  "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
  "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
];


// "2026-09-28" -> "SEP/28/2026" (sin pasar por zonas horarias)
function formatearFecha(fecha: string) {

  const [anio, mes, dia] = fecha.split("-");

  return `${MESES[Number(mes) - 1]}/${dia}/${anio}`;
}


function dinero(valor: number | string) {

  return Number(valor).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}


function libras(peso: string) {

  return String(Number(Number(peso).toFixed(2)));
}


// ============================================================
// PROGRESO (los puntos)
// ============================================================

function Progreso({ etapa }: { etapa: number }) {

  return (
    <span
      className="progreso"
      role="img"
      aria-label={`Etapa ${etapa + 1} de ${ETAPAS.length}`}
    >
      {ETAPAS.map((_, indice) => (
        <span
          key={indice}
          className={indice <= etapa ? "punto lleno" : "punto"}
        />
      ))}
    </span>
  );
}


// ============================================================
// PROPS
// ============================================================

interface ViajesClientesProps {
  accessToken: string;

  onRefreshToken: (
    accessToken: string
  ) => void;
}


// ============================================================
// COMPONENTE
// ============================================================

function ViajesClientes({
  accessToken,
  onRefreshToken,
}: ViajesClientesProps) {

  const [envios, setEnvios] = useState<Envio[]>([]);
  const [viajes, setViajes] = useState<Viaje[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);

  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  // Viajes abiertos por el usuario. Si no ha tocado ninguno,
  // se muestra abierto el más reciente.
  const [abiertos, setAbiertos] = useState<Record<number, boolean>>({});
  const [avisoMas, setAvisoMas] = useState<number | null>(null);


  // ==========================================================
  // CARGAR LOS TRES ENDPOINTS
  // ==========================================================

  useEffect(() => {

    async function cargarDatos() {

      try {

        setCargando(true);
        setError("");

        const [
          enviosData,
          viajesData,
          productosData,
        ] = await Promise.all([

          obtenerEnvios(accessToken, onRefreshToken),

          obtenerViajes(accessToken, onRefreshToken),

          obtenerProductos(accessToken, onRefreshToken),

        ]);

        setEnvios(enviosData);
        setViajes(viajesData);
        setProductos(productosData);

      } catch (error) {

        console.error(error);

        setError("No se pudieron cargar los datos.");

      } finally {

        setCargando(false);

      }

    }

    if (accessToken) {
      cargarDatos();
    }

  }, [
    accessToken,
    onRefreshToken,
  ]);


  // ==========================================================
  // CARGA Y ERROR
  // ==========================================================

  if (cargando) {

    return (
      <section>
        <Cargando mensaje="Cargando tus viajes..." />
      </section>
    );

  }

  if (error) {

    return (
      <section>
        <p className="error" role="alert">
          {error}
        </p>
      </section>
    );

  }


  // ==========================================================
  // VIAJES CON SUS ENVÍOS, DEL MÁS RECIENTE AL MÁS ANTIGUO
  // ==========================================================

  // Se muestran todos los viajes, tengan o no productos del cliente.
  const grupos = viajes
    .map((viaje) => ({
      viaje,
      envios: envios.filter((envio) => envio.viaje === viaje.id),
    }))
    .sort((a, b) => b.viaje.fecha.localeCompare(a.viaje.fecha));


  // El viaje actual es siempre el más reciente (el primero de la lista).
  function estaAbierto(viajeId: number, indice: number) {

    return abiertos[viajeId] ?? indice === 0;
  }


  return (

    <section className="viajes-cliente">

      <h1 className="titulo-viajes">
        <span>Viajes</span>
        <strong>Honduras</strong>
      </h1>


      {grupos.length === 0 && (
        <p className="vacio">
          Todavía no tienes envíos.
        </p>
      )}


      {grupos.map(({ viaje, envios: enviosDelViaje }, indice) => {

        // Solo el viaje actual (el más reciente) va en azul.
        const activo = indice === 0;

        const sinProductos = enviosDelViaje.length === 0;

        // Un viaje pasado sin productos queda como una pastilla con su
        // fecha; el actual siempre se puede abrir para añadir el "+".
        const abierto =
          estaAbierto(viaje.id, indice) && (!sinProductos || activo);

        const total = enviosDelViaje.reduce(
          (suma, envio) => suma + Number(envio.monto_total),
          0
        );

        const clase = [
          "tarjeta-viaje",
          activo ? "activo" : "completado",
          abierto ? "abierto" : "cerrado",
        ].join(" ");

        return (

          <article key={viaje.id} className={clase}>

            <div className="viaje-cabecera">

              <button
                type="button"
                className="viaje-titulo"
                aria-expanded={abierto}
                onClick={() =>
                  setAbiertos({ ...abiertos, [viaje.id]: !abierto })
                }
              >
                <span className="viaje-fecha">
                  {formatearFecha(viaje.fecha)}
                </span>

                {abierto && !sinProductos && (
                  <span className="viaje-total">
                    $ {dinero(total)}
                  </span>
                )}
              </button>

              {abierto && activo && (
                <button
                  type="button"
                  className="boton-mas"
                  aria-label="Añadir un pedido a este viaje"
                  onClick={() => setAvisoMas(viaje.id)}
                >
                  +
                </button>
              )}

            </div>


            {abierto && avisoMas === viaje.id && (
              <p className="aviso-mas" role="status">
                Pronto podrás añadir pedidos desde aquí.
              </p>
            )}


            {abierto && (

              <ul className="lista-envios">

                {enviosDelViaje.map((envio) => {

                  const producto = productos.find(
                    (producto) => producto.id === envio.producto
                  );

                  const etapa = etapaDe(envio.estado_entrega);

                  return (

                    <li key={envio.id} className="envio">

                      {/* Espacio para la foto del producto */}
                      <span className="envio-foto" aria-hidden="true" />

                      <div className="envio-detalle">

                        <span className="envio-nombre">
                          {producto?.nombre ?? "Pedido"}
                        </span>

                        <span className="envio-estado">
                          {ETAPAS[etapa].texto}
                        </span>

                        <Progreso etapa={etapa} />

                      </div>

                      <div className="envio-precio">

                        <span className="envio-peso">
                          {libras(envio.peso)}
                          <small> lb</small>
                        </span>

                        <span className="envio-monto">
                          $ {dinero(envio.subtotal)} <small>USD</small>
                        </span>

                        {Number(envio.fee_total) > 0 && (
                          <span className="envio-fee">
                            + $ {dinero(envio.fee_total)} USD Fee
                          </span>
                        )}

                      </div>

                    </li>

                  );

                })}

              </ul>

            )}

          </article>

        );

      })}

    </section>

  );

}


export default ViajesClientes;
