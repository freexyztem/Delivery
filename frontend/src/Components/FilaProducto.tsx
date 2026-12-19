import { useState } from "react";

import {
  ErrorDeValidacion,
  actualizarEnvio,
  actualizarProducto,
  eliminarEnvio,
  marcarImpresos,
  type DatosEnvio,
  type Envio,
  type Producto,
  type Tarifa,
  type Usuario,
  type Viaje,
} from "../Services/api";
import { CATEGORIAS, textoDeCategoria } from "../Services/categorias";
import { ETAPAS } from "../Services/etapas";
import { nombreDe } from "../Services/usuarios";
import HojaQR from "./HojaQR";
import Dinero from "./Dinero";
import IconoCategoria from "./IconoCategoria";


const numero = (texto: string) => (texto.trim() === "" ? "0" : texto.trim());


// ------------------------------------------------------------
// Peso, precio y cargos de un producto (al aprobarlo o después)
// ------------------------------------------------------------

interface FormularioPrecioProps {
  envio: Envio;
  producto: Producto | undefined;
  tarifas: Tarifa[];
  guardando: boolean;
  onGuardar: (datos: DatosEnvio) => void;
}


function FormularioPrecio({
  envio,
  producto,
  tarifas,
  guardando,
  onGuardar,
}: FormularioPrecioProps) {

  // Los electrónicos se cobran con precio fijo; el resto, por peso.
  const precioFijo = producto?.categoria === "ELECTRONICO";

  const [peso, setPeso] = useState(Number(envio.peso) ? String(Number(envio.peso)) : "");
  const [fijo, setFijo] = useState(Number(envio.precio_fijo) ? String(Number(envio.precio_fijo)) : "");
  const [tarifa, setTarifa] = useState(envio.tarifa ? String(envio.tarifa) : "");
  const [compra, setCompra] = useState(Number(envio.costo_compra) ? String(Number(envio.costo_compra)) : "");
  const [tarjeta, setTarjeta] = useState(Number(envio.fee_tarjeta) ? String(Number(envio.fee_tarjeta)) : "");
  const [premium, setPremium] = useState(Number(envio.fee_cuenta_premium) ? String(Number(envio.fee_cuenta_premium)) : "");
  const [extra, setExtra] = useState(Number(envio.extra_fee) ? String(Number(envio.extra_fee)) : "");

  const precioLibra = Number(
    tarifas.find((t) => String(t.id) === tarifa)?.precio_por_libra ?? 0
  );

  const total =
    (precioFijo ? Number(numero(fijo)) : Number(numero(peso)) * precioLibra) +
    Number(numero(compra)) +
    Number(numero(tarjeta)) +
    Number(numero(premium)) +
    Number(numero(extra));


  function guardar() {

    onGuardar({
      peso: numero(peso),
      precio_fijo: precioFijo ? numero(fijo) : "0",
      ...(tarifa ? { tarifa: Number(tarifa) } : {}),
      costo_compra: numero(compra),
      fee_tarjeta: numero(tarjeta),
      fee_cuenta_premium: numero(premium),
      extra_fee: numero(extra),
      ...(envio.aprobado ? {} : { aprobado: true }),
    });
  }


  const campo = (
    id: string,
    etiqueta: string,
    valor: string,
    cambiar: (v: string) => void,
    ayuda?: string
  ) => (
    <div className="campo-corto">
      <label htmlFor={`${id}-${envio.id}`}>{etiqueta}</label>
      <input
        id={`${id}-${envio.id}`}
        type="number"
        inputMode="decimal"
        min="0"
        step="0.01"
        value={valor}
        placeholder="0"
        onChange={(e) => cambiar(e.target.value)}
      />
      {ayuda && <span className="ayuda">{ayuda}</span>}
    </div>
  );


  return (
    <div className="formulario-precio">

      <p className="ayuda">
        {precioFijo
          ? "Electrónico: se cobra el precio fijo (el peso es solo para el envío)."
          : "Se cobra por peso según la tarifa."}
      </p>

      <div className="rejilla-campos">

        {campo("peso", "Peso (lb)", peso, setPeso)}

        {precioFijo
          ? campo("fijo", "Precio fijo ($)", fijo, setFijo)
          : (
            <div className="campo-corto">
              <label htmlFor={`tarifa-${envio.id}`}>Tarifa</label>
              <select
                id={`tarifa-${envio.id}`}
                value={tarifa}
                onChange={(e) => setTarifa(e.target.value)}
              >
                {!tarifa && <option value="">Elige la tarifa…</option>}
                {tarifas
                  .filter((t) => t.activa || String(t.id) === tarifa)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nombre} · ${Number(t.precio_por_libra)}/lb
                    </option>
                  ))}
              </select>
            </div>
          )}

        {campo("compra", "Costo de compra ($)", compra, setCompra)}
        {campo("tarjeta", "Fee de tarjeta ($)", tarjeta, setTarjeta)}
        {campo("premium", "Fee cuenta premium ($)", premium, setPremium)}
        {campo("extra", "Fee extra ($)", extra, setExtra)}

      </div>

      <div className="resumen-precio">
        <span>Total para el cliente</span>
        <strong>$ {total.toFixed(2)}</strong>
      </div>

      <button
        type="button"
        className="boton-principal pequeno"
        disabled={guardando}
        onClick={guardar}
      >
        {guardando
          ? "Guardando..."
          : envio.aprobado
            ? "Guardar cambios"
            : "Aprobar producto"}
      </button>

    </div>
  );
}


// ------------------------------------------------------------
// Fila de un producto: estado, revisar/aprobar y editar precio
// ------------------------------------------------------------

interface FilaProductoProps {
  accessToken: string;
  onRefreshToken: (accessToken: string) => void;
  envio: Envio;
  viaje: Viaje;
  producto: Producto | undefined;
  cliente: Usuario | undefined;
  tarifas: Tarifa[];
  // Con el envío ya guardado en el servidor.
  onCambio: (envio: Envio) => void;
  onEliminado: (envio: Envio) => void;
  // Oculta el nombre del cliente (cuando ya se agrupa por cliente).
  sinCliente?: boolean;

  // Tras editar los datos del producto hay que volver a pedir los datos.
  onProductoEditado?: () => void;
}


export default function FilaProducto({
  accessToken,
  onRefreshToken,
  envio,
  viaje,
  producto,
  cliente,
  tarifas,
  onCambio,
  onEliminado,
  sinCliente = false,
  onProductoEditado,
}: FilaProductoProps) {

  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [desplegado, setDesplegado] = useState(false);
  const [accion, setAccion] = useState<"" | "rechazar" | "eliminar">("");
  const [imprimiendo, setImprimiendo] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [editando, setEditando] = useState(false);
  const [nombreEd, setNombreEd] = useState("");
  const [rubroEd, setRubroEd] = useState("OTROS");
  const [cantidadEd, setCantidadEd] = useState("1");
  const [descripcionEd, setDescripcionEd] = useState("");


  function abrirEdicion() {

    setError("");
    setAccion("");
    setDesplegado(false);
    setNombreEd(producto?.nombre ?? "");
    setRubroEd(producto?.rubro ?? "OTROS");
    setCantidadEd(String(producto?.cantidad_items ?? 1));
    setDescripcionEd(producto?.descripcion ?? "");
    setEditando(!editando);
  }


  async function guardarProducto() {

    if (!producto) {
      return;
    }

    setError("");

    if (!nombreEd.trim()) {
      setError("Escribe el nombre del producto.");
      return;
    }

    const cantidad = Number(cantidadEd);

    if (!Number.isInteger(cantidad) || cantidad < 1) {
      setError("La cantidad debe ser un número entero de al menos 1.");
      return;
    }

    setOcupado(true);

    try {

      await actualizarProducto(accessToken, onRefreshToken, producto.id, {
        nombre: nombreEd.trim(),
        rubro: rubroEd,
        cantidad_items: cantidad,
        descripcion: descripcionEd.trim(),
      });

      setEditando(false);
      onProductoEditado?.();

    } catch (e) {

      setError(
        e instanceof ErrorDeValidacion
          ? Object.values(e.campos).flat().join(" ")
          : "No se pudo guardar el producto."
      );

    } finally {

      setOcupado(false);

    }
  }


  async function cambiar(datos: DatosEnvio) {

    setOcupado(true);
    setError("");

    try {

      onCambio(
        await actualizarEnvio(accessToken, onRefreshToken, envio.id, datos)
      );

      setDesplegado(false);

    } catch (e) {

      setError(
        e instanceof ErrorDeValidacion
          ? Object.values(e.campos)[0]
          : "No se pudo guardar el cambio."
      );

    } finally {

      setOcupado(false);

    }
  }


  // Tras el cuadro de impresión se anota que el QR ya salió.
  async function alTerminarImpresion() {

    setImprimiendo(false);

    try {

      const [actualizado] = await marcarImpresos(accessToken, onRefreshToken, [envio.id]);

      if (actualizado) onCambio(actualizado);

    } catch {
      // Solo es un recordatorio visual; no se interrumpe al usuario.
    }
  }


  async function eliminar() {

    setOcupado(true);
    setError("");

    try {

      await eliminarEnvio(accessToken, onRefreshToken, envio.id);
      onEliminado(envio);

    } catch (e) {

      setError(
        e instanceof Error && !e.message.startsWith("Error ")
          ? e.message
          : "No se pudo eliminar el producto."
      );
      setAccion("");

    } finally {

      setOcupado(false);

    }
  }


  const inactivo = !envio.activo;

  return (
    <li className={`fila-producto${inactivo ? " inactivo" : ""}${envio.qr_impreso && !inactivo ? " qr-impreso" : ""}`}>

      <div className="fila-admin">

        <span className="icono-producto" aria-hidden="true">
          <IconoCategoria categoria={producto?.rubro ?? "OTROS"} />
        </span>

        <div className="fila-datos">

          <strong>{producto?.nombre ?? "Producto"}</strong>

          <span className="suave">
            {!sinCliente && <>{cliente ? nombreDe(cliente) : "Cliente"} · </>}
            {textoDeCategoria(producto?.rubro ?? "OTROS")}
            {producto && producto.cantidad_items > 1
              ? ` ×${producto.cantidad_items}`
              : ""}
          </span>

          <span className="suave">
            {Number(envio.peso)} lb ·{" "}
            <Dinero usd={envio.monto_total} cambio={viaje.tipo_cambio_lps} />
          </span>

          {producto?.descripcion && (
            <span className="suave">{producto.descripcion}</span>
          )}

          {inactivo && <span className="etiqueta">Desactivado</span>}

          {envio.rechazado && (
            <span className="etiqueta rechazado">
              Rechazado{envio.motivo_rechazo ? `: ${envio.motivo_rechazo}` : ""}
            </span>
          )}

        </div>

        <div className="fila-acciones">

          {envio.aprobado && !inactivo && (
            <select
              aria-label={`Estado de ${producto?.nombre ?? "producto"}`}
              value={envio.estado_entrega}
              disabled={ocupado}
              onChange={(e) => cambiar({ estado_entrega: e.target.value })}
            >
              {ETAPAS.map((etapa) => (
                <option key={etapa.estado} value={etapa.estado}>
                  {etapa.texto}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            className={envio.aprobado ? "boton-secundario" : "boton-principal pequeno"}
            aria-expanded={desplegado}
            onClick={() => setDesplegado(!desplegado)}
          >
            {envio.aprobado ? "Precio" : "Revisar"}
          </button>

        </div>

      </div>

      <div className="acciones-producto">

        {producto && (
          <button type="button" className="boton-secundario" onClick={abrirEdicion}>
            Editar
          </button>
        )}

        {!envio.rechazado && (
          <button
            type="button"
            className="boton-secundario"
            onClick={() => {
              setAccion(accion === "rechazar" ? "" : "rechazar");
              setDesplegado(false);
            }}
          >
            Rechazar
          </button>
        )}

        <button
          type="button"
          className="boton-secundario"
          disabled={ocupado}
          onClick={() => cambiar({ activo: !envio.activo })}
        >
          {envio.activo ? "Desactivar" : "Activar"}
        </button>

        {envio.activo && !envio.rechazado && (
          <button
            type="button"
            className={envio.qr_impreso ? "boton-secundario impreso" : "boton-secundario"}
            onClick={() => setImprimiendo(true)}
          >
            {envio.qr_impreso ? "QR impreso ✓" : "Imprimir QR"}
          </button>
        )}

        <button
          type="button"
          className="boton-peligro"
          onClick={() => setAccion(accion === "eliminar" ? "" : "eliminar")}
        >
          Eliminar
        </button>

      </div>

      {accion === "rechazar" && (
        <div className="confirmar-accion">
          <input
            aria-label="Motivo del rechazo"
            placeholder="Motivo (opcional)"
            maxLength={200}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
          <button
            type="button"
            className="boton-peligro"
            disabled={ocupado}
            onClick={() => {
              cambiar({ rechazado: true, motivo_rechazo: motivo.trim() });
              setAccion("");
            }}
          >
            Confirmar rechazo
          </button>
        </div>
      )}

      {accion === "eliminar" && (
        <div className="confirmar-accion">
          <span>¿Eliminar este producto definitivamente?</span>
          <button type="button" className="boton-secundario" onClick={() => setAccion("")}>
            No
          </button>
          <button type="button" className="boton-peligro" disabled={ocupado} onClick={eliminar}>
            Sí, eliminar
          </button>
        </div>
      )}

      {editando && (
        <div className="formulario-producto">
          <label htmlFor={`ed-nombre-${envio.id}`}>Nombre</label>
          <input
            id={`ed-nombre-${envio.id}`}
            maxLength={200}
            value={nombreEd}
            onChange={(e) => setNombreEd(e.target.value)}
          />

          <label htmlFor={`ed-rubro-${envio.id}`}>Categoría</label>
          <select
            id={`ed-rubro-${envio.id}`}
            value={rubroEd}
            onChange={(e) => setRubroEd(e.target.value)}
          >
            {CATEGORIAS.map((c) => (
              <option key={c.valor} value={c.valor}>{c.texto}</option>
            ))}
          </select>

          <label htmlFor={`ed-cantidad-${envio.id}`}>Cantidad de artículos</label>
          <input
            id={`ed-cantidad-${envio.id}`}
            inputMode="numeric"
            value={cantidadEd}
            onChange={(e) => setCantidadEd(e.target.value)}
          />

          <label htmlFor={`ed-descripcion-${envio.id}`}>Descripción</label>
          <textarea
            id={`ed-descripcion-${envio.id}`}
            rows={3}
            value={descripcionEd}
            onChange={(e) => setDescripcionEd(e.target.value)}
          />

          {rubroEd !== (producto?.rubro ?? rubroEd) &&
            (rubroEd === "ELECTRONICO") !== (producto?.rubro === "ELECTRONICO") && (
              <p className="ayuda">
                Cambia la forma de cobrar: {rubroEd === "ELECTRONICO"
                  ? "pasará a precio fijo; deberás fijarlo."
                  : "pasará a cobrarse por peso y se quitará el precio fijo."}
              </p>
            )}

          <div className="acciones-form">
            <button type="button" className="boton-principal pequeno" disabled={ocupado} onClick={guardarProducto}>
              Guardar
            </button>
            <button type="button" className="boton-secundario" onClick={() => setEditando(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}

      {error && <p className="error" role="alert">{error}</p>}

      {imprimiendo && (
        <HojaQR
          etiquetas={[{ sku: envio.sku }]}
          onTerminar={alTerminarImpresion}
        />
      )}

      {desplegado && (
        <FormularioPrecio
          envio={envio}
          producto={producto}
          tarifas={tarifas}
          guardando={ocupado}
          onGuardar={cambiar}
        />
      )}

    </li>
  );
}
