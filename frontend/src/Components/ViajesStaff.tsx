import { useEffect, useState } from "react";

import {
  escanearCodigo,
  marcarEnvio,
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
import BotonCheck from "./BotonCheck";
import Cargando from "./Cargando";
import EscanerQR, { type RespuestaEscaneo } from "./EscanerQR";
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
  // Viaje con la cámara abierta.
  const [escaneando, setEscaneando] = useState<number | null>(null);
  const [errorMarca, setErrorMarca] = useState("");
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


  function reemplazar(nuevo: Envio) {
    setEnvios((anteriores) =>
      anteriores.map((e) => (e.id === nuevo.id ? nuevo : e))
    );
  }


  async function marcarAMano(envio: Envio, rolActual: string, marcado: boolean) {

    setErrorMarca("");

    try {
      reemplazar(
        await marcarEnvio(accessToken, onRefreshToken, envio.id, rolActual, marcado)
      );
    } catch {
      setErrorMarca("No se pudo cambiar la marca. Inténtalo de nuevo.");
    }
  }


  async function alEscanear(
    viajeId: number,
    rolActual: string,
    codigo: string
  ): Promise<RespuestaEscaneo> {

    try {

      const { envio, ya_marcado } = await escanearCodigo(
        accessToken,
        onRefreshToken,
        { codigo, viaje: viajeId, rol: rolActual }
      );

      reemplazar(envio);

      const nombre =
        productos.find((p) => p.id === envio.producto)?.nombre ?? envio.sku;

      return {
        ok: true,
        texto: ya_marcado
          ? `${nombre} ya estaba marcado.`
          : `✓ ${nombre} marcado.`,
      };

    } catch (e) {

      return {
        ok: false,
        texto:
          e instanceof Error && !e.message.startsWith("Error ")
            ? e.message
            : "No se pudo marcar el producto.",
      };

    }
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

            {abierto && lista.length > 0 && (
              <div className="barra-escaneo">
                <button
                  type="button"
                  className="boton-camara"
                  aria-label="Escanear QR"
                  onClick={() => setEscaneando(viaje.id)}
                >
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 8h3l1.500-2.500h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
                    <circle cx="12" cy="13.500" r="3.500" />
                  </svg>
                  <span>Escanear QR</span>
                </button>
              </div>
            )}

            {abierto && errorMarca && (
              <p className="error" role="alert">{errorMarca}</p>
            )}

            {escaneando === viaje.id && (
              <EscanerQR
                titulo={`Escanear · ${ROLES_STAFF.find((r) => r.valor === rol)?.texto}`}
                onCodigo={(codigo) => alEscanear(viaje.id, rol, codigo)}
                onCerrar={() => setEscaneando(null)}
              />
            )}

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

                      <BotonCheck
                        marcado={envio.marcas.includes(rol)}
                        etiqueta={`Marcar ${producto?.nombre ?? "producto"}`}
                        onCambiar={(m) => marcarAMano(envio, rol, m)}
                      />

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
