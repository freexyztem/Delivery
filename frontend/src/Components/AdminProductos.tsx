import { useState } from "react";

import {
  ErrorDeValidacion,
  actualizarEnvio,
  type Envio,
  type Producto,
  type Usuario,
  type Viaje,
} from "../Services/api";
import { ETAPAS, formatearFecha } from "../Services/etapas";
import { nombreDe } from "../Services/usuarios";
import Dinero from "./Dinero";


interface AdminProductosProps {
  accessToken: string;
  onRefreshToken: (accessToken: string) => void;
  envios: Envio[];
  viajes: Viaje[];
  productos: Producto[];
  usuarios: Usuario[];
  onCambio: (envio: Envio) => void;
}


export default function AdminProductos({
  accessToken,
  onRefreshToken,
  envios,
  viajes,
  productos,
  usuarios,
  onCambio,
}: AdminProductosProps) {

  const [soloPendientes, setSoloPendientes] = useState(false);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState<number | null>(null);

  const pendientes = envios.filter((envio) => !envio.aprobado).length;


  async function cambiar(
    envio: Envio,
    datos: Partial<Pick<Envio, "aprobado" | "estado_entrega">>
  ) {

    setOcupado(envio.id);
    setError("");

    try {

      onCambio(
        await actualizarEnvio(accessToken, onRefreshToken, envio.id, datos)
      );

    } catch (e) {

      setError(
        e instanceof ErrorDeValidacion
          ? Object.values(e.campos)[0]
          : "No se pudo guardar el cambio."
      );

    } finally {

      setOcupado(null);

    }
  }


  const grupos = [...viajes]
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
    .map((viaje) => ({
      viaje,
      envios: envios.filter(
        (envio) =>
          envio.viaje === viaje.id && (!soloPendientes || !envio.aprobado)
      ),
    }))
    .filter((grupo) => grupo.envios.length > 0);


  return (
    <div className="admin-productos">

      <div className="filtros" role="group" aria-label="Filtro">
        <button
          type="button"
          className={!soloPendientes ? "filtro activo" : "filtro"}
          onClick={() => setSoloPendientes(false)}
        >
          Todos ({envios.length})
        </button>
        <button
          type="button"
          className={soloPendientes ? "filtro activo" : "filtro"}
          onClick={() => setSoloPendientes(true)}
        >
          Por aprobar ({pendientes})
        </button>
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      {grupos.length === 0 && (
        <p className="vacio">
          {soloPendientes ? "No hay productos por aprobar." : "Aún no hay productos."}
        </p>
      )}

      {grupos.map(({ viaje, envios: lista }) => (

        <article key={viaje.id} className="tarjeta-admin">

          <h3>{formatearFecha(viaje.fecha)}</h3>

          <ul>

            {lista.map((envio) => {

              const producto = productos.find((p) => p.id === envio.producto);
              const cliente = usuarios.find((u) => u.id === envio.cliente);

              return (

                <li key={envio.id} className="fila-admin">

                  <div className="fila-datos">

                    <strong>{producto?.nombre ?? "Producto"}</strong>

                    <span className="suave">
                      {cliente ? nombreDe(cliente) : "Cliente"} ·{" "}
                      {Number(envio.peso)} lb ·{" "}
                      <Dinero usd={envio.monto_total} cambio={viaje.tipo_cambio_lps} />
                    </span>

                  </div>

                  <div className="fila-acciones">

                    {envio.aprobado ? (
                      <select
                        aria-label={`Estado de ${producto?.nombre ?? "producto"}`}
                        value={envio.estado_entrega}
                        disabled={ocupado === envio.id}
                        onChange={(e) =>
                          cambiar(envio, { estado_entrega: e.target.value })
                        }
                      >
                        {ETAPAS.map((etapa) => (
                          <option key={etapa.estado} value={etapa.estado}>
                            {etapa.texto}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <button
                        type="button"
                        className="boton-principal pequeno"
                        disabled={ocupado === envio.id}
                        onClick={() => cambiar(envio, { aprobado: true })}
                      >
                        Aprobar
                      </button>
                    )}

                  </div>

                </li>

              );

            })}

          </ul>

        </article>

      ))}

    </div>
  );
}
