import { useCallback, useEffect, useState } from "react";

import {
  obtenerEnvios,
  obtenerMensajes,
  obtenerProductos,
  obtenerStaff,
  obtenerTarifas,
  obtenerUsuarios,
  obtenerViajes,
  type AsignacionStaff,
  type Envio,
  type Mensaje,
  type Producto,
  type Tarifa,
  type Usuario,
  type Viaje,
} from "../Services/api";
import AdminMensajes from "./AdminMensajes";
import AdminProductos from "./AdminProductos";
import AdminStaff from "./AdminStaff";
import AdminUsuarios from "./AdminUsuarios";
import Cargando from "./Cargando";


type Pestana = "productos" | "staff" | "mensajes" | "usuarios";


interface PanelAdminProps {
  accessToken: string;
  onRefreshToken: (accessToken: string) => void;
  miId: number;
}


export default function PanelAdmin({
  accessToken,
  onRefreshToken,
  miId,
}: PanelAdminProps) {

  const [pestana, setPestana] = useState<Pestana>("productos");

  const [envios, setEnvios] = useState<Envio[]>([]);
  const [viajes, setViajes] = useState<Viaje[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [asignaciones, setAsignaciones] = useState<AsignacionStaff[]>([]);
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [tarifas, setTarifas] = useState<Tarifa[]>([]);

  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");


  // Tras añadir un producto se piden de nuevo los productos y envíos.
  const recargarProductos = useCallback(async () => {

    const [e, p] = await Promise.all([
      obtenerEnvios(accessToken, onRefreshToken),
      obtenerProductos(accessToken, onRefreshToken),
    ]);

    setEnvios(e);
    setProductos(p);

  }, [accessToken, onRefreshToken]);


  const recargarMensajes = useCallback(async () => {

    setMensajes(await obtenerMensajes(accessToken, onRefreshToken));

  }, [accessToken, onRefreshToken]);


  useEffect(() => {

    async function cargar() {

      try {

        setCargando(true);
        setError("");

        const [e, v, p, u, s, m, t] = await Promise.all([
          obtenerEnvios(accessToken, onRefreshToken),
          obtenerViajes(accessToken, onRefreshToken),
          obtenerProductos(accessToken, onRefreshToken),
          obtenerUsuarios(accessToken, onRefreshToken),
          obtenerStaff(accessToken, onRefreshToken),
          obtenerMensajes(accessToken, onRefreshToken),
          obtenerTarifas(accessToken, onRefreshToken),
        ]);

        setEnvios(e);
        setViajes(v);
        setProductos(p);
        setUsuarios(u);
        setAsignaciones(s);
        setMensajes(m);
        setTarifas(t);

      } catch (error) {

        console.error(error);
        setError("No se pudieron cargar los datos.");

      } finally {

        setCargando(false);

      }
    }

    if (accessToken) {
      cargar();
    }

    // Solo al abrir el panel: los cambios se aplican en pantalla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  if (cargando) {
    return (
      <section>
        <Cargando mensaje="Cargando el panel..." />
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


  const pendientes = envios.filter((e) => !e.aprobado).length;

  const pestanas: { id: Pestana; texto: string }[] = [
    { id: "productos", texto: pendientes ? `Productos (${pendientes})` : "Productos" },
    { id: "staff", texto: "Staff" },
    { id: "mensajes", texto: "Mensajes" },
    { id: "usuarios", texto: "Usuarios" },
  ];


  return (
    <section className="panel-admin">

      <h1 className="titulo-viajes">
        <span>Panel</span>
        <strong>Administrador</strong>
      </h1>

      <div className="pestanas" role="tablist">
        {pestanas.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={pestana === p.id}
            className={pestana === p.id ? "pestana activa" : "pestana"}
            onClick={() => setPestana(p.id)}
          >
            {p.texto}
          </button>
        ))}
      </div>

      {pestana === "productos" && (
        <AdminProductos
          accessToken={accessToken}
          onRefreshToken={onRefreshToken}
          envios={envios}
          viajes={viajes}
          productos={productos}
          usuarios={usuarios}
          tarifas={tarifas}
          onCambio={(nuevo) =>
            setEnvios(envios.map((e) => (e.id === nuevo.id ? nuevo : e)))
          }
          onCreado={recargarProductos}
        />
      )}

      {pestana === "staff" && (
        <AdminStaff
          accessToken={accessToken}
          onRefreshToken={onRefreshToken}
          viajes={viajes}
          usuarios={usuarios}
          asignaciones={asignaciones}
          onAsignada={(a) => setAsignaciones([...asignaciones, a])}
          onQuitada={(id) =>
            setAsignaciones(asignaciones.filter((a) => a.id !== id))
          }
        />
      )}

      {pestana === "usuarios" && (
        <AdminUsuarios
          accessToken={accessToken}
          onRefreshToken={onRefreshToken}
          usuarios={usuarios}
          onCreado={(nuevo) => setUsuarios([...usuarios, nuevo])}
        />
      )}

      {pestana === "mensajes" && (
        <AdminMensajes
          accessToken={accessToken}
          onRefreshToken={onRefreshToken}
          miId={miId}
          usuarios={usuarios}
          enviados={mensajes}
          onEnviado={recargarMensajes}
        />
      )}

    </section>
  );
}
