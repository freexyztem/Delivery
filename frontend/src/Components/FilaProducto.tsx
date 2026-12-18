import { useState } from "react";

import {
  ErrorDeValidacion,
  actualizarEnvio,
  eliminarEnvio,
  marcarEnvio,
  mensajeDeError,
  type DatosEnvio,
  type Envio,
  type Producto,
  type Tarifa,
  type Usuario,
  type Viaje,
} from "../Services/api";
import { textoDeCategoria } from "../Services/categorias";
import { ETAPAS } from "../Services/etapas";
import { ROLES_STAFF, nombreDe } from "../Services/usuarios";
import BotonCheck from "./BotonCheck";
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
}: FilaProductoProps) {

  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [desplegado, setDesplegado] = useState(false);
  const [accion, setAccion] = useState<"" | "rechazar" | "eliminar">("");
  const [imprimiendo, setImprimiendo] = useState(false);
  const [motivo, setMotivo] = useState("");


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


  async function marcar(rol: string, marcado: boolean) {

    setOcupado(true);
    setError("");

    try {

      onCambio(
        await marcarEnvio(accessToken, onRefreshToken, envio.id, rol, marcado)
      );

    } catch (e) {

      setError(mensajeDeError(e, "No se pudo cambiar la marca."));

    } finally {

      setOcupado(false);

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
    <li className={inactivo ? "fila-producto inactivo" : "fila-producto"}>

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

      {envio.aprobado && envio.activo && !envio.rechazado && (
        <div className="marcas-roles" role="group" aria-label="Checks por rol">
          {ROLES_STAFF.map((r) => (
            <div key={r.valor} className="marca-rol">
              <BotonCheck
                marcado={envio.marcas.includes(r.valor)}
                etiqueta={`${r.texto}: ${producto?.nombre ?? "producto"}`}
                deshabilitado={ocupado}
                onCambiar={(m) => marcar(r.valor, m)}
              />
              <span>{r.texto}</span>
            </div>
          ))}
        </div>
      )}

      <div className="acciones-producto">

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

        <button
          type="button"
          className="boton-secundario"
          onClick={() => setImprimiendo(true)}
        >
          Imprimir QR
        </button>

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

      {error && <p className="error" role="alert">{error}</p>}

      {imprimiendo && (
        <HojaQR
          etiquetas={[{ sku: envio.sku }]}
          onTerminar={() => setImprimiendo(false)}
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
