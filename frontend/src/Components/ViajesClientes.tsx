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
import Dinero from "./Dinero";
import IconoCategoria from "./IconoCategoria";
import NuevoProducto from "./NuevoProducto";
import { ETAPAS, etapaDe, formatearFecha } from "../Services/etapas";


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
  const [agregando, setAgregando] = useState(false);

  // Se incrementa para volver a pedir los datos tras añadir un producto.
  const [version, setVersion] = useState(0);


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
    version,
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


  if (agregando) {

    return (
      <section className="viajes-cliente">
        <NuevoProducto
          accessToken={accessToken}
          onRefreshToken={onRefreshToken}
          onCancelar={() => setAgregando(false)}
          onCreado={() => {
            setAgregando(false);
            setVersion(version + 1);
          }}
        />
      </section>
    );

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

        const cambio = viaje.tipo_cambio_lps;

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
                    <Dinero usd={total} cambio={cambio} />
                  </span>
                )}
              </button>

              {abierto && activo && (
                <button
                  type="button"
                  className="boton-mas"
                  aria-label="Añadir un pedido a este viaje"
                  onClick={() => setAgregando(true)}
                >
                  +
                </button>
              )}

            </div>




            {abierto && (

              <ul className="lista-envios">

                {enviosDelViaje.map((envio) => {

                  const producto = productos.find(
                    (producto) => producto.id === envio.producto
                  );

                  const etapa = etapaDe(envio.estado_entrega);

                  return (

                    <li key={envio.id} className="envio">

                      <span className="envio-foto" aria-hidden="true">
                        <IconoCategoria categoria={producto?.rubro ?? "OTROS"} tamano={34} />
                      </span>

                      <div className="envio-detalle">

                        <span className="envio-nombre">
                          {producto?.nombre ?? "Pedido"}
                        </span>

                        <span className="envio-estado">
                          {envio.aprobado
                            ? ETAPAS[etapa].texto
                            : "pendiente de aprobación"}
                        </span>

                        <Progreso etapa={etapa} />

                      </div>

                      <div className="envio-precio">

                        <span className="envio-peso">
                          {libras(envio.peso)}
                          <small> lb</small>
                        </span>

                        <span className="envio-monto">
                          <Dinero usd={envio.subtotal} cambio={cambio} sigla />
                        </span>

                        {Number(envio.fee_total) > 0 && (
                          <span className="envio-fee">
                            + <Dinero usd={envio.fee_total} cambio={cambio} sigla /> Fee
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
