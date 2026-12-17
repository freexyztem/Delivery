import { useEffect, useState } from "react";

import {
  obtenerEnvios,
  obtenerProductos,
  obtenerStaff,
  obtenerViajes,
  type AsignacionStaff,
  type Envio,
  type Producto,
  type Viaje,
} from "../Services/api";
import { ETAPAS, etapaDe, formatearFecha } from "../Services/etapas";
import { ROLES_STAFF } from "../Services/usuarios";
import Cargando from "./Cargando";
import IconoCategoria from "./IconoCategoria";
import Progreso from "./Progreso";


interface ViajesStaffProps {
  accessToken: string;
  onRefreshToken: (accessToken: string) => void;
  miId: number;
}


// Viajes que el administrador asignó al personal, en acordeón.
export default function ViajesStaff({
  accessToken,
  onRefreshToken,
  miId,
}: ViajesStaffProps) {

  const [viajes, setViajes] = useState<Viaje[]>([]);
  const [envios, setEnvios] = useState<Envio[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [asignaciones, setAsignaciones] = useState<AsignacionStaff[]>([]);
  const [abiertos, setAbiertos] = useState<Record<number, boolean>>({});
  // Rol elegido; "" = el primero en el que tiene viajes.
  const [rolElegido, setRolElegido] = useState("");
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");


  useEffect(() => {

    async function cargar() {

      try {

        const [v, e, p, a] = await Promise.all([
          obtenerViajes(accessToken, onRefreshToken),
          obtenerEnvios(accessToken, onRefreshToken),
          obtenerProductos(accessToken, onRefreshToken),
          obtenerStaff(accessToken, onRefreshToken),
        ]);

        setViajes(v);
        setEnvios(e);
        setProductos(p);
        setAsignaciones(a);

      } catch (e) {

        console.error(e);
        setError("No se pudieron cargar tus viajes.");

      } finally {

        setCargando(false);

      }
    }

    if (accessToken) {
      cargar();
    }

    // Solo al abrir la pantalla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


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
        <p className="error" role="alert">{error}</p>
      </section>
    );
  }


  const ordenados = [...viajes].sort((a, b) => b.fecha.localeCompare(a.fecha));

  const mias = asignaciones.filter((a) => a.usuario === miId);
  const viajesDelRol = (rol: string) =>
    ordenados.filter((v) => mias.some((a) => a.viaje === v.id && a.rol === rol));

  const rol =
    rolElegido ||
    ROLES_STAFF.find((r) => viajesDelRol(r.valor).length > 0)?.valor ||
    ROLES_STAFF[0].valor;

  const delRol = viajesDelRol(rol);


  return (
    <section className="viajes-cliente">

      <h1 className="titulo-viajes">
        <span>Mis viajes</span>
        <strong>Honduras</strong>
      </h1>

      <div className="pestanas" role="tablist" aria-label="Rol">
        {ROLES_STAFF.map((r) => (
          <button
            key={r.valor}
            type="button"
            role="tab"
            aria-selected={rol === r.valor}
            className={rol === r.valor ? "pestana activa" : "pestana"}
            onClick={() => setRolElegido(r.valor)}
          >
            {r.texto} ({viajesDelRol(r.valor).length})
          </button>
        ))}
      </div>

      {delRol.length === 0 && (
        <p className="vacio">
          No tienes viajes asignados como{" "}
          {ROLES_STAFF.find((r) => r.valor === rol)?.texto.toLowerCase()}.
        </p>
      )}

      {delRol.map((viaje, indice) => {

        const abierto = abiertos[viaje.id] ?? false;
        const activo = indice === 0;
        const lista = envios
          .filter((e) => e.viaje === viaje.id)
          .sort((a, b) =>
            (a.cliente_nombre ?? "").localeCompare(b.cliente_nombre ?? "")
          );

        return (

          <article
            key={viaje.id}
            className={[
              "tarjeta-viaje",
              activo ? "activo" : "completado",
              abierto ? "abierto" : "cerrado",
            ].join(" ")}
          >

            <div className="viaje-cabecera">
              <button
                type="button"
                className="viaje-titulo"
                aria-expanded={abierto}
                onClick={() => setAbiertos({ ...abiertos, [viaje.id]: !abierto })}
              >
                <span className="viaje-fecha">{formatearFecha(viaje.fecha)}</span>
                {abierto && (
                  <span className="rol-staff">
                    {lista.length} producto{lista.length === 1 ? "" : "s"}
                  </span>
                )}
              </button>
            </div>

            {abierto && lista.length === 0 && (
              <p className="viaje-vacio">No hay productos aprobados en este viaje.</p>
            )}

            {abierto && lista.length > 0 && (
              <ul className="lista-envios">
                {lista.map((envio) => {

                  const producto = productos.find((p) => p.id === envio.producto);
                  const etapa = etapaDe(envio.estado_entrega);

                  return (
                    <li key={envio.id} className="envio">

                      <span className="envio-foto" aria-hidden="true">
                        <IconoCategoria categoria={producto?.rubro ?? "OTROS"} tamano={34} />
                      </span>

                      <div className="envio-detalle">
                        <span className="envio-nombre">{producto?.nombre ?? "Pedido"}</span>
                        <span className="envio-cliente">{envio.cliente_nombre ?? "Cliente"}</span>
                        <span className="envio-estado">{ETAPAS[etapa].texto}</span>
                        <Progreso etapa={etapa} />
                      </div>

                      <div className="envio-precio">
                        <span className="envio-peso">
                          {String(Number(Number(envio.peso).toFixed(2)))}
                          <small> lb</small>
                        </span>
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
