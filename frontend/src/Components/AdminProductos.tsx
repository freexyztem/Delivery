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
  onEliminado: (envio: Envio) => void;
  onProductoEditado: () => void;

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
  onEliminado,
  onProductoEditado,
  onCreado,
}: AdminProductosProps) {

  const [filtro, setFiltro] = useState<"todos" | "pendientes" | "rechazados" | "inactivos">("todos");
  const [anadiendo, setAnadiendo] = useState(false);

  // "Todos" solo lleva los productos en curso: sin rechazar ni desactivar.
  const enCurso = (e: Envio) => e.activo && !e.rechazado;
  const cuentas = {
    todos: envios.filter(enCurso).length,
    pendientes: envios.filter((e) => enCurso(e) && !e.aprobado).length,
    rechazados: envios.filter((e) => e.activo && e.rechazado).length,
    inactivos: envios.filter((e) => !e.activo).length,
  };

  const coincide = (e: Envio) =>
    filtro === "todos"
      ? enCurso(e)
      : filtro === "pendientes"
        ? enCurso(e) && !e.aprobado
        : filtro === "rechazados"
          ? e.activo && e.rechazado
          : !e.activo;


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
            setFiltro("pendientes");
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
          envio.viaje === viaje.id && coincide(envio)
      ),
    }))
    .filter((grupo) => grupo.envios.length > 0);


  return (
    <div className="admin-productos">

      <div className="filtros" role="group" aria-label="Filtro">
        {(
          [
            ["todos", "Todos"],
            ["pendientes", "Por aprobar"],
            ["rechazados", "Rechazados"],
            ["inactivos", "Desactivados"],
          ] as const
        ).map(([id, texto]) => (
          <button
            key={id}
            type="button"
            className={filtro === id ? "filtro activo" : "filtro"}
            aria-pressed={filtro === id}
            onClick={() => setFiltro(id)}
          >
            {texto} ({cuentas[id]})
          </button>
        ))}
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
          {filtro === "todos" ? "Aún no hay productos." : "No hay productos en esta lista."}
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
                onEliminado={onEliminado}
                onProductoEditado={onProductoEditado}
              />
            ))}

          </ul>

        </article>

      ))}

    </div>
  );
}
