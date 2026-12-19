import { useState, type FormEvent } from "react";

import {
  ErrorDeValidacion,
  actualizarViaje,
  asignarStaff,
  crearGasto,
  actualizarTarifa,
  crearTarifa,
  eliminarTarifa,
  crearViaje,
  eliminarGasto,
  eliminarViaje,
  escanearCodigo,
  obtenerViaje,
  quitarStaff,
  type AsignacionStaff,
  type Envio,
  type GastoViaje,
  type Producto,
  type Tarifa,
  type Usuario,
  type Viaje,
  marcarImpresos,
} from "../Services/api";
import { formatearFecha } from "../Services/etapas";
import { ROLES_STAFF, nombreDe } from "../Services/usuarios";
import Dinero from "./Dinero";
import EscanerQR, { type RespuestaEscaneo } from "./EscanerQR";
import FilaProducto from "./FilaProducto";
import HojaQR from "./HojaQR";


interface AdminViajesProps {
  accessToken: string;
  onRefreshToken: (accessToken: string) => void;
  viajes: Viaje[];
  usuarios: Usuario[];
  asignaciones: AsignacionStaff[];
  gastos: GastoViaje[];
  tarifas: Tarifa[];
  envios: Envio[];
  productos: Producto[];
  onEnvio: (envio: Envio) => void;
  onEnvioEliminado: (envio: Envio) => void;
  onProductoEditado: () => void;
  onTarifa: (tarifa: Tarifa) => void;
  onTarifaEliminada: (id: number) => void;
  onViaje: (viaje: Viaje) => void;
  onViajeEliminado: (id: number) => void;
  onAsignaciones: (asignaciones: AsignacionStaff[]) => void;
  onGastos: (gastos: GastoViaje[]) => void;
}


const mensajeDe = (e: unknown, defecto: string) =>
  e instanceof ErrorDeValidacion
    ? Object.values(e.campos)[0]
    : e instanceof Error && !e.message.startsWith("Error ")
      ? e.message
      : defecto;


export default function AdminViajes(props: AdminViajesProps) {

  const { accessToken, onRefreshToken, viajes, onViaje } = props;

  const [formulario, setFormulario] = useState(false);
  const [fecha, setFecha] = useState("");
  const [nombre, setNombre] = useState("");
  const [cambio, setCambio] = useState("27.1000");
  const [tarifaNueva, setTarifaNueva] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);


  async function alCrear(evento: FormEvent) {

    evento.preventDefault();

    if (!fecha) {
      setError("Elige la fecha del viaje.");
      return;
    }

    setEnviando(true);
    setError("");

    try {

      onViaje(
        await crearViaje(accessToken, onRefreshToken, {
          fecha,
          nombre: nombre.trim(),
          tipo_cambio_lps: cambio,
          tarifa: tarifaNueva ? Number(tarifaNueva) : null,
        })
      );

      setFormulario(false);
      setFecha("");
      setNombre("");

    } catch (e) {

      setError(mensajeDe(e, "No se pudo crear el viaje."));

    } finally {

      setEnviando(false);

    }
  }


  const ordenados = [...viajes].sort((a, b) => b.fecha.localeCompare(a.fecha));


  return (
    <div className="admin-viajes">

      {!formulario && (
        <div className="filtros">
          <button
            type="button"
            className="filtro anadir"
            onClick={() => setFormulario(true)}
          >
            + Nuevo viaje
          </button>
        </div>
      )}

      {formulario && (
        <form className="tarjeta-admin" onSubmit={alCrear} noValidate>

          <h3>Nuevo viaje</h3>

          <div className="campo">
            <label htmlFor="nv-fecha">Fecha</label>
            <input
              id="nv-fecha"
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
            />
          </div>

          <div className="campo">
            <label htmlFor="nv-nombre">Nombre (opcional)</label>
            <input
              id="nv-nombre"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
          </div>

          <div className="campo">
            <label htmlFor="nv-cambio">Lempiras por dólar</label>
            <input
              id="nv-cambio"
              inputMode="decimal"
              value={cambio}
              onChange={(e) => setCambio(e.target.value)}
            />
          </div>

          <div className="campo">
            <label htmlFor="nv-tarifa">Tarifa por libra</label>
            <select
              id="nv-tarifa"
              value={tarifaNueva}
              onChange={(e) => setTarifaNueva(e.target.value)}
            >
              <option value="">Sin tarifa del viaje</option>
              {props.tarifas.filter((t) => t.activa).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre} · ${Number(t.precio_por_libra)}/lb
                </option>
              ))}
            </select>
          </div>

          {error && <p className="error" role="alert">{error}</p>}

          <div className="acciones-form">
            <button
              type="button"
              className="boton-secundario"
              onClick={() => {
                setFormulario(false);
                setError("");
              }}
            >
              Cancelar
            </button>
            <button type="submit" className="boton-principal pequeno" disabled={enviando}>
              {enviando ? "Creando..." : "Crear viaje"}
            </button>
          </div>

        </form>
      )}

      <GestionTarifas
        accessToken={accessToken}
        onRefreshToken={onRefreshToken}
        tarifas={props.tarifas}
        onTarifa={props.onTarifa}
        onTarifaEliminada={props.onTarifaEliminada}
      />

      {ordenados.length === 0 && !formulario && (
        <p className="vacio">Aún no hay viajes. Crea el primero.</p>
      )}

      {ordenados.map((viaje) => (
        <TarjetaViaje key={viaje.id} viaje={viaje} {...props} />
      ))}

    </div>
  );
}


function TarjetaViaje({
  viaje,
  accessToken,
  onRefreshToken,
  usuarios,
  asignaciones,
  gastos,
  tarifas,
  envios,
  productos,
  onEnvio,
  onEnvioEliminado,
  onProductoEditado,
  onViaje,
  onViajeEliminado,
  onAsignaciones,
  onGastos,
}: AdminViajesProps & { viaje: Viaje }) {

  const personal = usuarios.filter((u) => u.rol === "staff" && u.is_active);
  const delViaje = asignaciones.filter((a) => a.viaje === viaje.id);
  const susGastos = gastos.filter((g) => g.viaje === viaje.id);

  const [editando, setEditando] = useState(false);
  const [fecha, setFecha] = useState(viaje.fecha);
  const [nombre, setNombre] = useState(viaje.nombre);
  const [cambio, setCambio] = useState(viaje.tipo_cambio_lps);
  const [tarifa, setTarifa] = useState(viaje.tarifa ? String(viaje.tarifa) : "");

  const [persona, setPersona] = useState("");
  const [rol, setRol] = useState<string>(ROLES_STAFF[0].valor);

  const [concepto, setConcepto] = useState("");
  const [monto, setMonto] = useState("");

  const [confirmar, setConfirmar] = useState(false);
  const [verProductos, setVerProductos] = useState(false);
  const [imprimiendo, setImprimiendo] = useState(false);
  const [escaneando, setEscaneando] = useState(false);
  const [rolEscaneo, setRolEscaneo] = useState<string>(ROLES_STAFF[0].valor);
  const [abierto, setAbierto] = useState(false);
  const [error, setError] = useState("");

  const todosSusEnvios = envios.filter((e) => e.viaje === viaje.id);
  // Los rechazados y desactivados no cuentan.
  const susEnvios = todosSusEnvios.filter((e) => e.activo && !e.rechazado);
  async function alTerminarImpresion() {

    setImprimiendo(false);

    try {

      const hechos = await marcarImpresos(
        accessToken,
        onRefreshToken,
        susEnvios.map((e) => e.id)
      );

      hechos.forEach(onEnvio);

    } catch {
      // Es solo un recordatorio visual.
    }
  }

  const porAprobar = susEnvios.filter((e) => !e.aprobado).length;

  // Un cliente por bloque, con sus productos de este viaje.
  const clientes = Array.from(new Set(todosSusEnvios.map((e) => e.cliente)))
    .map((id) => ({
      id,
      usuario: usuarios.find((u) => u.id === id),
      envios: todosSusEnvios.filter((e) => e.cliente === id),
    }))
    .sort((a, b) =>
      (a.usuario ? nombreDe(a.usuario) : "").localeCompare(
        b.usuario ? nombreDe(b.usuario) : ""
      )
    );


  // Los totales se recalculan en el servidor.
  async function refrescar() {
    onViaje(await obtenerViaje(accessToken, onRefreshToken, viaje.id));
  }


  async function intentar(accion: () => Promise<void>, defecto: string) {

    setError("");

    try {
      await accion();
    } catch (e) {
      setError(mensajeDe(e, defecto));
    }
  }


  const guardar = () =>
    intentar(async () => {
      onViaje(
        await actualizarViaje(accessToken, onRefreshToken, viaje.id, {
          fecha,
          nombre: nombre.trim(),
          tipo_cambio_lps: cambio,
          tarifa: tarifa ? Number(tarifa) : null,
        })
      );
      setEditando(false);
    }, "No se pudo guardar el viaje.");


  const asignar = () =>
    intentar(async () => {
      if (!persona) {
        throw new Error("Elige a quién asignar.");
      }
      const nueva = await asignarStaff(accessToken, onRefreshToken, {
        viaje: viaje.id,
        usuario: Number(persona),
        rol,
      });
      onAsignaciones([...asignaciones, nueva]);
      setPersona("");
    }, "No se pudo asignar.");


  const quitar = (id: number) =>
    intentar(async () => {
      await quitarStaff(accessToken, onRefreshToken, id);
      onAsignaciones(asignaciones.filter((a) => a.id !== id));
    }, "No se pudo quitar la asignación.");


  const anadirGasto = () =>
    intentar(async () => {
      if (!concepto.trim() || !monto) {
        throw new Error("Escribe el concepto y el monto del gasto.");
      }
      const nuevo = await crearGasto(accessToken, onRefreshToken, {
        viaje: viaje.id,
        concepto: concepto.trim(),
        monto,
      });
      onGastos([...gastos, nuevo]);
      setConcepto("");
      setMonto("");
      await refrescar();
    }, "No se pudo añadir el gasto.");


  const quitarGasto = (id: number) =>
    intentar(async () => {
      await eliminarGasto(accessToken, onRefreshToken, id);
      onGastos(gastos.filter((g) => g.id !== id));
      await refrescar();
    }, "No se pudo quitar el gasto.");


  async function alEscanear(codigo: string): Promise<RespuestaEscaneo> {

    try {

      const { envio, ya_marcado } = await escanearCodigo(
        accessToken,
        onRefreshToken,
        { codigo, viaje: viaje.id, rol: rolEscaneo }
      );

      onEnvio(envio);

      const nombre =
        productos.find((p) => p.id === envio.producto)?.nombre ?? envio.sku;

      return {
        ok: true,
        texto: ya_marcado ? `${nombre} ya estaba marcado.` : `✓ ${nombre} marcado.`,
      };

    } catch (e) {

      return {
        ok: false,
        texto: mensajeDe(e, "No se pudo marcar el producto."),
      };

    }
  }


  const borrar = () =>
    intentar(async () => {
      await eliminarViaje(accessToken, onRefreshToken, viaje.id);
      onViajeEliminado(viaje.id);
    }, "No se pudo eliminar el viaje.");


  const dinero = (valor?: string) => (
    <Dinero usd={valor ?? "0"} cambio={viaje.tipo_cambio_lps} />
  );


  return (
    <article className={abierto ? "tarjeta-admin viaje-admin abierto" : "tarjeta-admin viaje-admin"}>

      <button
        type="button"
        className="acordeon-cabecera"
        aria-expanded={abierto}
        onClick={() => setAbierto(!abierto)}
      >
        <span className="acordeon-titulo">
          <strong>{formatearFecha(viaje.fecha)}</strong>
          {viaje.nombre && <span className="suave"> · {viaje.nombre}</span>}
          <span className="suave acordeon-resumen">
            {susEnvios.length} producto{susEnvios.length === 1 ? "" : "s"}
            {porAprobar > 0 ? ` · ${porAprobar} por aprobar` : ""}
          </span>
        </span>
        <span className="acordeon-flecha" aria-hidden="true">{abierto ? "−" : "+"}</span>
      </button>

      {abierto && (
      <div className="acordeon-cuerpo">

      <dl className="resumen-viaje">
        <div>
          <dt>Tarifa</dt>
          <dd>
            {(() => {
              const t = tarifas.find((x) => x.id === viaje.tarifa);
              return t ? `${t.nombre} · $${Number(t.precio_por_libra)}/lb` : "Sin definir";
            })()}
          </dd>
        </div>
        <div><dt>Peso</dt><dd>{viaje.peso_total ?? "0"} lb</dd></div>
        <div><dt>Productos</dt><dd>{viaje.cantidad_envios ?? 0}</dd></div>
        <div><dt>Ingresos</dt><dd>{dinero(viaje.ingresos_totales)}</dd></div>
        <div><dt>Fees</dt><dd>{dinero(viaje.fees_totales)}</dd></div>
        <div><dt>Gastos</dt><dd>{dinero(viaje.gastos_totales)}</dd></div>
        <div><dt>Ganancia</dt><dd>{dinero(viaje.ganancia)}</dd></div>
      </dl>

      {error && <p className="error" role="alert">{error}</p>}

      {editando ? (
        <div className="editar-viaje">
          <div className="campo">
            <label htmlFor={`ev-fecha-${viaje.id}`}>Fecha</label>
            <input
              id={`ev-fecha-${viaje.id}`}
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
            />
          </div>
          <div className="campo">
            <label htmlFor={`ev-nombre-${viaje.id}`}>Nombre</label>
            <input
              id={`ev-nombre-${viaje.id}`}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
          </div>
          <div className="campo">
            <label htmlFor={`ev-cambio-${viaje.id}`}>Lempiras por dólar</label>
            <input
              id={`ev-cambio-${viaje.id}`}
              inputMode="decimal"
              value={cambio}
              onChange={(e) => setCambio(e.target.value)}
            />
          </div>
          <div className="campo">
            <label htmlFor={`ev-tarifa-${viaje.id}`}>Tarifa por libra</label>
            <select
              id={`ev-tarifa-${viaje.id}`}
              value={tarifa}
              onChange={(e) => setTarifa(e.target.value)}
            >
              <option value="">Sin tarifa del viaje</option>
              {tarifas
                .filter((t) => t.activa || String(t.id) === tarifa)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre} · ${Number(t.precio_por_libra)}/lb
                  </option>
                ))}
            </select>
          </div>
          <div className="acciones-form">
            <button type="button" className="boton-secundario" onClick={() => setEditando(false)}>
              Cancelar
            </button>
            <button type="button" className="boton-principal pequeno" onClick={guardar}>
              Guardar
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="boton-secundario" onClick={() => setEditando(true)}>
          Editar fecha y datos
        </button>
      )}

      <button
        type="button"
        className="boton-secundario boton-desplegar"
        aria-expanded={verProductos}
        onClick={() => setVerProductos(!verProductos)}
      >
        {verProductos ? "Ocultar" : "Ver"} clientes y productos ({susEnvios.length})
        {porAprobar > 0 && <span className="insignia">{porAprobar} por aprobar</span>}
      </button>

      {verProductos && (
        <div className="clientes-viaje">

          {susEnvios.length > 0 && (
            <div className="acciones-producto">

              <button
                type="button"
                className="boton-secundario"
                onClick={() => setImprimiendo(true)}
              >
                Imprimir QR del viaje ({susEnvios.length})
                {susEnvios.some((e) => !e.qr_impreso) ? ` · faltan ${susEnvios.filter((e) => !e.qr_impreso).length}` : " · todos impresos ✓"}
              </button>

              <select
                aria-label="Rol para escanear"
                value={rolEscaneo}
                onChange={(e) => setRolEscaneo(e.target.value)}
              >
                {ROLES_STAFF.map((r) => (
                  <option key={r.valor} value={r.valor}>{r.texto}</option>
                ))}
              </select>

              <button
                type="button"
                className="boton-camara"
                onClick={() => setEscaneando(true)}
              >
                Escanear QR
              </button>

            </div>
          )}

          {imprimiendo && (
            <HojaQR
              etiquetas={[...susEnvios]
                .sort((a, b) => a.sku.localeCompare(b.sku))
                .map((e) => ({ sku: e.sku }))}
              onTerminar={alTerminarImpresion}
            />
          )}

          {escaneando && (
            <EscanerQR
              titulo={`Escanear · ${ROLES_STAFF.find((r) => r.valor === rolEscaneo)?.texto}`}
              onCodigo={alEscanear}
              onCerrar={() => setEscaneando(false)}
            />
          )}

          {clientes.length === 0 && (
            <p className="suave">Este viaje aún no tiene productos.</p>
          )}

          {clientes.map((c) => (
            <section key={c.id} className="cliente-viaje">

              <h4>
                {c.usuario ? nombreDe(c.usuario) : "Cliente"}
                <span className="suave"> · {c.envios.length} producto{c.envios.length === 1 ? "" : "s"}</span>
              </h4>

              <ul>
                {c.envios.map((envio) => (
                  <FilaProducto
                    key={envio.id}
                    accessToken={accessToken}
                    onRefreshToken={onRefreshToken}
                    envio={envio}
                    viaje={viaje}
                    producto={productos.find((p) => p.id === envio.producto)}
                    cliente={c.usuario}
                    tarifas={tarifas}
                    sinCliente
                    onCambio={onEnvio}
                    onEliminado={onEnvioEliminado}
                    onProductoEditado={onProductoEditado}
                  />
                ))}
              </ul>

            </section>
          ))}

        </div>
      )}

      <div className="viaje-columnas">

      <section>

      <h4>Staff</h4>

      {delViaje.length === 0 && <p className="suave">Sin staff asignado.</p>}

      <ul>
        {delViaje.map((a) => {

          const p = usuarios.find((u) => u.id === a.usuario);
          const r = ROLES_STAFF.find((x) => x.valor === a.rol);

          return (
            <li key={a.id} className="fila-admin">
              <div className="fila-datos">
                <strong>{p ? nombreDe(p) : "Usuario"}</strong>
                <span className="suave">{r?.texto ?? a.rol}</span>
              </div>
              <button type="button" className="boton-secundario" onClick={() => quitar(a.id)}>
                Quitar
              </button>
            </li>
          );

        })}
      </ul>

      {personal.length === 0 ? (
        <p className="ayuda">
          No hay usuarios de staff activos. Créalos en la pestaña Usuarios.
        </p>
      ) : (
        <div className="asignar">
          <select aria-label="Persona" value={persona} onChange={(e) => setPersona(e.target.value)}>
            <option value="">Persona…</option>
            {personal.map((u) => (
              <option key={u.id} value={u.id}>{nombreDe(u)}</option>
            ))}
          </select>
          <select aria-label="Rol" value={rol} onChange={(e) => setRol(e.target.value)}>
            {ROLES_STAFF.map((r) => (
              <option key={r.valor} value={r.valor}>{r.texto}</option>
            ))}
          </select>
          <button type="button" className="boton-principal pequeno" onClick={asignar}>
            Asignar
          </button>
        </div>
      )}

      </section>

      <section>

      <h4>Gastos del viaje</h4>

      {susGastos.length === 0 && <p className="suave">Sin gastos registrados.</p>}

      <ul>
        {susGastos.map((g) => (
          <li key={g.id} className="fila-admin">
            <div className="fila-datos">
              <strong>{g.concepto}</strong>
              <span className="suave">{dinero(g.monto)}</span>
            </div>
            <button type="button" className="boton-secundario" onClick={() => quitarGasto(g.id)}>
              Quitar
            </button>
          </li>
        ))}
      </ul>

      <div className="asignar">
        <input
          aria-label="Concepto del gasto"
          placeholder="Concepto (pasaje, propina…)"
          value={concepto}
          onChange={(e) => setConcepto(e.target.value)}
        />
        <input
          aria-label="Monto del gasto (USD)"
          placeholder="Monto USD"
          inputMode="decimal"
          value={monto}
          onChange={(e) => setMonto(e.target.value)}
        />
        <button type="button" className="boton-principal pequeno" onClick={anadirGasto}>
          Añadir gasto
        </button>
      </div>

      </section>

      </div>

      <div className="zona-peligro">
        {confirmar ? (
          <>
            <span>¿Eliminar este viaje?</span>
            <button type="button" className="boton-secundario" onClick={() => setConfirmar(false)}>
              No
            </button>
            <button type="button" className="boton-peligro" onClick={borrar}>
              Sí, eliminar
            </button>
          </>
        ) : (
          <button type="button" className="boton-peligro" onClick={() => setConfirmar(true)}>
            Eliminar viaje
          </button>
        )}
      </div>

      </div>
      )}

    </article>
  );
}


function GestionTarifas({
  accessToken,
  onRefreshToken,
  tarifas,
  onTarifa,
  onTarifaEliminada,
}: {
  accessToken: string;
  onRefreshToken: (accessToken: string) => void;
  tarifas: Tarifa[];
  onTarifa: (tarifa: Tarifa) => void;
  onTarifaEliminada: (id: number) => void;
}) {

  const [abierto, setAbierto] = useState(false);
  const [editando, setEditando] = useState<number | null>(null);
  const [nombreEd, setNombreEd] = useState("");
  const [precioEd, setPrecioEd] = useState("");
  const [confirmando, setConfirmando] = useState<number | null>(null);

  function editar(t: Tarifa) {
    setError("");
    setConfirmando(null);
    setEditando(t.id);
    setNombreEd(t.nombre);
    setPrecioEd(String(Number(t.precio_por_libra)));
  }

  async function guardar(id: number) {

    setError("");

    if (!nombreEd.trim() || !precioEd) {
      setError("Escribe el nombre y el precio por libra.");
      return;
    }

    try {

      onTarifa(
        await actualizarTarifa(accessToken, onRefreshToken, id, {
          nombre: nombreEd.trim(),
          precio_por_libra: precioEd.replace(",", "."),
        })
      );
      setEditando(null);

    } catch (e) {

      setError(mensajeDe(e, "No se pudo guardar la tarifa."));

    }
  }

  async function alternarActiva(t: Tarifa) {

    setError("");

    try {

      onTarifa(
        await actualizarTarifa(accessToken, onRefreshToken, t.id, { activa: !t.activa })
      );

    } catch (e) {

      setError(mensajeDe(e, "No se pudo cambiar la tarifa."));

    }
  }

  async function borrar(id: number) {

    setError("");

    try {

      await eliminarTarifa(accessToken, onRefreshToken, id);
      onTarifaEliminada(id);
      setConfirmando(null);

    } catch (e) {

      setConfirmando(null);
      setError(mensajeDe(e, "No se pudo eliminar la tarifa."));

    }
  }
  const [nombre, setNombre] = useState("");
  const [precio, setPrecio] = useState("");
  const [error, setError] = useState("");

  async function crear(evento: FormEvent) {

    evento.preventDefault();
    setError("");

    if (!nombre.trim() || !precio) {
      setError("Escribe el nombre y el precio por libra.");
      return;
    }

    try {

      onTarifa(
        await crearTarifa(accessToken, onRefreshToken, {
          nombre: nombre.trim(),
          precio_por_libra: precio.replace(",", "."),
        })
      );

      setNombre("");
      setPrecio("");

    } catch (e) {

      setError(mensajeDe(e, "No se pudo crear la tarifa."));

    }
  }

  return (
    <article className="tarjeta-admin">

      <button
        type="button"
        className="boton-secundario"
        aria-expanded={abierto}
        onClick={() => setAbierto(!abierto)}
      >
        Tarifas ({tarifas.length})
      </button>

      {abierto && (
        <>
          <ul>
            {tarifas.map((t) => (
              <li key={t.id} className="fila-admin">
                {editando === t.id ? (
                  <div className="asignar tarifa-nueva">
                    <input
                      aria-label="Nombre de la tarifa"
                      value={nombreEd}
                      onChange={(e) => setNombreEd(e.target.value)}
                    />
                    <input
                      aria-label="Precio por libra (USD)"
                      inputMode="decimal"
                      value={precioEd}
                      onChange={(e) => setPrecioEd(e.target.value)}
                    />
                    <button type="button" className="boton-principal pequeno" onClick={() => guardar(t.id)}>
                      Guardar
                    </button>
                    <button type="button" className="boton-secundario" onClick={() => setEditando(null)}>
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="fila-datos">
                      <strong>{t.nombre}</strong>
                      <span className="suave">
                        ${Number(t.precio_por_libra)}/lb{t.activa ? "" : " · inactiva"}
                      </span>
                    </div>
                    <div className="acciones-form">
                      <button type="button" className="boton-secundario" onClick={() => editar(t)}>
                        Editar
                      </button>
                      <button type="button" className="boton-secundario" onClick={() => alternarActiva(t)}>
                        {t.activa ? "Desactivar" : "Activar"}
                      </button>
                      {confirmando === t.id ? (
                        <>
                          <button type="button" className="boton-peligro pequeno" onClick={() => borrar(t.id)}>
                            Sí, eliminar
                          </button>
                          <button type="button" className="boton-secundario" onClick={() => setConfirmando(null)}>
                            No
                          </button>
                        </>
                      ) : (
                        <button type="button" className="boton-peligro pequeno" onClick={() => setConfirmando(t.id)}>
                          Eliminar
                        </button>
                      )}
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>

          <form className="asignar tarifa-nueva" onSubmit={crear} noValidate>
            <input
              aria-label="Nombre de la tarifa"
              placeholder="Nombre (Regular…)"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
            />
            <input
              aria-label="Precio por libra (USD)"
              placeholder="USD por libra"
              inputMode="decimal"
              value={precio}
              onChange={(e) => setPrecio(e.target.value)}
            />
            <button type="submit" className="boton-principal pequeno">
              Crear tarifa
            </button>
          </form>

          {error && <p className="error" role="alert">{error}</p>}
        </>
      )}

    </article>
  );
}
