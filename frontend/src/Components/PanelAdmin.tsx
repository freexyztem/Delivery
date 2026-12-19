import { useCallback, useEffect, useState } from "react";

import {
  obtenerEnvios,
  obtenerGastos,
  obtenerMensajes,
  obtenerProductos,
  obtenerStaff,
  obtenerTarifas,
  obtenerViaje,
  obtenerUsuarios,
  obtenerViajes,
  type AsignacionStaff,
  type Envio,
  type GastoViaje,
  type Mensaje,
  type Producto,
  type Tarifa,
  type Usuario,
  type Viaje,
} from "../Services/api";
import AdminCambios from "./AdminCambios";
import AdminMensajes from "./AdminMensajes";
import AdminProductos from "./AdminProductos";
import AdminUsuarios from "./AdminUsuarios";
import AdminViajes from "./AdminViajes";
import IconoPestana from "./IconoPestana";
import Cargando from "./Cargando";


type Pestana = "productos" | "viajes" | "mensajes" | "usuarios" | "cambios";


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
  const [gastos, setGastos] = useState<GastoViaje[]>([]);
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


  // Tras editar un producto cambian sus datos y, a veces, los precios.
  const alEditarProducto = useCallback(async () => {

    await recargarProductos();

    try {
      setViajes(await obtenerViajes(accessToken, onRefreshToken));
    } catch {
      // Los totales se corrigen al recargar.
    }

  }, [accessToken, onRefreshToken, recargarProductos]);


  const recargarMensajes = useCallback(async () => {

    setMensajes(await obtenerMensajes(accessToken, onRefreshToken, true));

  }, [accessToken, onRefreshToken]);


  // Cambia un producto y recalcula los totales de su viaje.
  const alCambiarEnvio = useCallback(
    async (nuevo: Envio) => {

      setEnvios((anteriores) =>
        anteriores.map((e) => (e.id === nuevo.id ? nuevo : e))
      );

      try {

        const viaje = await obtenerViaje(accessToken, onRefreshToken, nuevo.viaje);

        setViajes((anteriores) =>
          anteriores.map((v) => (v.id === viaje.id ? viaje : v))
        );

      } catch {
        // Los totales se corrigen al recargar; el cambio ya está guardado.
      }
    },
    [accessToken, onRefreshToken]
  );


  const alEliminarEnvio = useCallback(
    async (eliminado: Envio) => {

      setEnvios((anteriores) => anteriores.filter((e) => e.id !== eliminado.id));

      try {

        const viaje = await obtenerViaje(accessToken, onRefreshToken, eliminado.viaje);

        setViajes((anteriores) =>
          anteriores.map((v) => (v.id === viaje.id ? viaje : v))
        );

      } catch {
        // Los totales se corrigen al recargar.
      }
    },
    [accessToken, onRefreshToken]
  );


  useEffect(() => {

    async function cargar() {

      try {

        setCargando(true);
        setError("");

        const [e, v, p, u, s, m, t, g] = await Promise.all([
          obtenerEnvios(accessToken, onRefreshToken),
          obtenerViajes(accessToken, onRefreshToken),
          obtenerProductos(accessToken, onRefreshToken),
          obtenerUsuarios(accessToken, onRefreshToken),
          obtenerStaff(accessToken, onRefreshToken),
          obtenerMensajes(accessToken, onRefreshToken, true),
          obtenerTarifas(accessToken, onRefreshToken),
          obtenerGastos(accessToken, onRefreshToken),
        ]);

        setEnvios(e);
        setViajes(v);
        setProductos(p);
        setUsuarios(u);
        setAsignaciones(s);
        setMensajes(m);
        setTarifas(t);
        setGastos(g);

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

  const pestanas: { id: Pestana; texto: string; aviso?: number }[] = [
    { id: "productos", texto: "Productos", aviso: pendientes },
    { id: "viajes", texto: "Viajes" },
    { id: "mensajes", texto: "Mensajes" },
    { id: "usuarios", texto: "Usuarios" },
    { id: "cambios", texto: "Cambios" },
  ];


  return (
    <section className="panel-admin">

      <h1 className="titulo-viajes">
        <span>Panel</span>
        <strong>Administrador</strong>
      </h1>

      <div className="pestanas pestanas-iconos" role="tablist">
        {pestanas.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={pestana === p.id}
            aria-label={p.aviso ? `${p.texto} (${p.aviso} por aprobar)` : p.texto}
            title={p.texto}
            className={pestana === p.id ? "pestana pestana-icono activa" : "pestana pestana-icono"}
            onClick={() => setPestana(p.id)}
          >
            <IconoPestana tipo={p.id} />
            {p.aviso ? <span className="aviso-pestana">{p.aviso}</span> : null}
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
          onCambio={alCambiarEnvio}
          onEliminado={alEliminarEnvio}
          onProductoEditado={alEditarProducto}
          onCreado={recargarProductos}
        />
      )}

      {pestana === "viajes" && (
        <AdminViajes
          accessToken={accessToken}
          onRefreshToken={onRefreshToken}
          viajes={viajes}
          usuarios={usuarios}
          asignaciones={asignaciones}
          gastos={gastos}
          tarifas={tarifas}
          envios={envios}
          productos={productos}
          onEnvio={alCambiarEnvio}
          onEnvioEliminado={alEliminarEnvio}
          onProductoEditado={alEditarProducto}
          onTarifa={(t) =>
            setTarifas(
              tarifas.some((x) => x.id === t.id)
                ? tarifas.map((x) => (x.id === t.id ? t : x))
                : [...tarifas, t]
            )
          }
          onTarifaEliminada={(id) => setTarifas(tarifas.filter((x) => x.id !== id))}
          onViaje={(v) =>
            setViajes(
              viajes.some((x) => x.id === v.id)
                ? viajes.map((x) => (x.id === v.id ? v : x))
                : [...viajes, v]
            )
          }
          onViajeEliminado={(id) => setViajes(viajes.filter((v) => v.id !== id))}
          onAsignaciones={setAsignaciones}
          onGastos={setGastos}
        />
      )}

      {pestana === "usuarios" && (
        <AdminUsuarios
          accessToken={accessToken}
          onRefreshToken={onRefreshToken}
          usuarios={usuarios}
          miId={miId}
          onCreado={(nuevo) => setUsuarios([...usuarios, nuevo])}
          onActualizado={(u) =>
            setUsuarios(usuarios.map((x) => (x.id === u.id ? u : x)))
          }
          onEliminado={(id) => {
            setUsuarios(usuarios.filter((x) => x.id !== id));
            setAsignaciones(asignaciones.filter((a) => a.usuario !== id));
          }}
        />
      )}

      {pestana === "cambios" && (
        <AdminCambios
          accessToken={accessToken}
          onRefreshToken={onRefreshToken}
          usuarios={usuarios}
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
