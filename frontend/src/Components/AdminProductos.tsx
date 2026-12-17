import { useState } from "react";

import {
  type Envio,
  type Producto,
  type Tarifa,
  type Usuario,
  type Viaje,
} from "../Services/api";
import { formatearFecha } from "../Services/etapas";
import FilaProducto from "./FilaProducto";
import NuevoProducto from "./NuevoProducto";


interface AdminProductosProps {
  accessToken: string;
  onRefreshToken: (accessToken: string) => void;
  envios: Envio[];
  viajes: Viaje[];
  productos: Producto[];
  usuarios: Usuario[];
  tarifas: Tarifa[];
  onCambio: (envio: Envio) => void;

  // Tras añadir un producto hay que volver a pedir los datos.
  onCreado: () => void;
}


// ------------------------------------------------------------
// Lista de productos
// ------------------------------------------------------------

export default function AdminProductos({
  accessToken,
  onRefreshToken,
  envios,
  viajes,
  productos,
  usuarios,
  tarifas,
  onCambio,
  onCreado,
}: AdminProductosProps) {

  const [soloPendientes, setSoloPendientes] = useState(false);
  const [anadiendo, setAnadiendo] = useState(false);

  const pendientes = envios.filter((envio) => !envio.aprobado).length;


  if (anadiendo) {

    return (
      <article className="tarjeta-admin">
        <NuevoProducto
          accessToken={accessToken}
          onRefreshToken={onRefreshToken}
          clientes={usuarios}
          viajes={viajes}
          tarifas={tarifas}
          onCancelar={() => setAnadiendo(false)}
          onCreado={() => {
            setAnadiendo(false);
            setSoloPendientes(true);
            onCreado();
          }}
        />
      </article>
    );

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
        <button
          type="button"
          className="filtro anadir"
          onClick={() => setAnadiendo(true)}
        >
          + Añadir producto
        </button>
      </div>

      {grupos.length === 0 && (
        <p className="vacio">
          {soloPendientes ? "No hay productos por aprobar." : "Aún no hay productos."}
        </p>
      )}

      {grupos.map(({ viaje, envios: lista }) => (

        <article key={viaje.id} className="tarjeta-admin">

          <h3>{formatearFecha(viaje.fecha)}</h3>

          <ul>

            {lista.map((envio) => (
              <FilaProducto
                key={envio.id}
                accessToken={accessToken}
                onRefreshToken={onRefreshToken}
                envio={envio}
                viaje={viaje}
                producto={productos.find((p) => p.id === envio.producto)}
                cliente={usuarios.find((u) => u.id === envio.cliente)}
                tarifas={tarifas}
                onCambio={onCambio}
              />
            ))}

          </ul>

        </article>

      ))}

    </div>
  );
}
