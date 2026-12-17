import { useState, type FormEvent } from "react";

import {
  ErrorDeValidacion,
  solicitarProducto,
  type Envio,
  type Tarifa,
  type Usuario,
  type Viaje,
} from "../Services/api";
import { CATEGORIAS } from "../Services/categorias";
import { formatearFecha } from "../Services/etapas";
import { nombreDe } from "../Services/usuarios";
import IconoCategoria from "./IconoCategoria";


interface NuevoProductoProps {
  accessToken: string;
  onRefreshToken: (accessToken: string) => void;
  onCreado: (envio: Envio) => void;
  onCancelar: () => void;

  // Solo el administrador: elige cliente y viaje.
  clientes?: Usuario[];
  viajes?: Viaje[];
  tarifas?: Tarifa[];
}


export default function NuevoProducto({
  accessToken,
  onRefreshToken,
  onCreado,
  onCancelar,
  clientes,
  viajes,
  tarifas = [],
}: NuevoProductoProps) {

  const esAdmin = clientes !== undefined;

  const viajeActual = viajes
    ? [...viajes].sort((a, b) => b.fecha.localeCompare(a.fecha))[0]
    : undefined;

  const [nombre, setNombre] = useState("");
  const [rubro, setRubro] = useState("");
  const [cantidad, setCantidad] = useState("1");
  const [descripcion, setDescripcion] = useState("");
  const [cliente, setCliente] = useState("");
  const [viaje, setViaje] = useState(viajeActual ? String(viajeActual.id) : "");

  // Tarifa que el administrador cambió a mano ("" = la sugerida).
  const [tarifaElegida, setTarifaElegida] = useState("");

  // Sugerida: la del viaje, si no la última del cliente, si no la primera activa.
  const activas = tarifas.filter((t) => t.activa);
  const delViaje = viajes?.find((v) => String(v.id) === viaje)?.tarifa;
  const delCliente = clientes?.find((u) => String(u.id) === cliente)?.ultima_tarifa;
  const sugerida =
    [delViaje, delCliente].find((id) => id && activas.some((t) => t.id === id)) ??
    activas[0]?.id;
  const tarifa = tarifaElegida || (sugerida ? String(sugerida) : "");

  const [errores, setErrores] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);


  async function alEnviar(evento: FormEvent) {

    evento.preventDefault();

    const nuevos: Record<string, string> = {};

    if (!nombre.trim()) nuevos.nombre = "Escribe el nombre del producto.";
    if (!rubro) nuevos.rubro = "Elige una categoría.";
    if (esAdmin && !cliente) nuevos.cliente = "Elige el cliente.";

    setErrores(nuevos);

    if (Object.keys(nuevos).length > 0) {
      return;
    }

    setEnviando(true);

    try {

      onCreado(
        await solicitarProducto(accessToken, onRefreshToken, {
          nombre: nombre.trim(),
          rubro,
          cantidad_items: Number(cantidad) || 1,
          descripcion: descripcion.trim(),
          ...(esAdmin ? {
                cliente: Number(cliente),
                viaje: Number(viaje),
                ...(tarifa ? { tarifa: Number(tarifa) } : {}),
              } : {}),
        })
      );

    } catch (e) {

      if (e instanceof ErrorDeValidacion) {
        // Los errores generales llegan sin campo.
        const { non_field_errors: general, ...campos } = e.campos;
        setErrores(general ? { ...campos, general } : campos);
      } else {
        setErrores({ general: "No se pudo añadir el producto." });
      }

    } finally {

      setEnviando(false);

    }
  }


  return (
    <form className="nuevo-producto" onSubmit={alEnviar} noValidate>

      <h3>Añadir producto</h3>

      {esAdmin && (
        <>
          <div className="campo">
            <label htmlFor="np-cliente">Cliente</label>
            <select
              id="np-cliente"
              value={cliente}
              onChange={(e) => setCliente(e.target.value)}
            >
              <option value="">Elige…</option>
              {clientes
                .filter((u) => u.rol === "cliente" && u.is_active)
                .map((u) => (
                  <option key={u.id} value={u.id}>{nombreDe(u)}</option>
                ))}
            </select>
            {errores.cliente && <p className="error">{errores.cliente}</p>}
          </div>

          <div className="campo">
            <label htmlFor="np-viaje">Viaje</label>
            <select
              id="np-viaje"
              value={viaje}
              onChange={(e) => setViaje(e.target.value)}
            >
              {[...(viajes ?? [])]
                .sort((a, b) => b.fecha.localeCompare(a.fecha))
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {formatearFecha(v.fecha)}
                  </option>
                ))}
            </select>
          </div>

          <div className="campo">
            <label htmlFor="np-tarifa">Tarifa</label>
            <select
              id="np-tarifa"
              value={tarifa}
              onChange={(e) => setTarifaElegida(e.target.value)}
            >
              {activas.length === 0 && (
                <option value="">Sin tarifas (créala en Viajes)</option>
              )}
              {activas.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre} · ${Number(t.precio_por_libra)}/lb
                </option>
              ))}
            </select>
            <p className="ayuda">
              Se propone la del viaje; puedes cambiarla antes de añadir.
            </p>
            {errores.tarifa && <p className="error">{errores.tarifa}</p>}
          </div>
        </>
      )}

      <div className="campo">
        <label htmlFor="np-nombre">¿Qué producto es?</label>
        <input
          id="np-nombre"
          value={nombre}
          maxLength={200}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Ej. Zapatos deportivos"
        />
        {errores.nombre && <p className="error">{errores.nombre}</p>}
      </div>

      <fieldset className="campo">
        <legend>Categoría</legend>

        <div className="categorias" role="radiogroup" aria-label="Categoría">
          {CATEGORIAS.map((c) => (
            <button
              key={c.valor}
              type="button"
              role="radio"
              aria-checked={rubro === c.valor}
              className={rubro === c.valor ? "categoria elegida" : "categoria"}
              onClick={() => setRubro(c.valor)}
            >
              <IconoCategoria categoria={c.valor} />
              <span>{c.texto}</span>
            </button>
          ))}
        </div>

        {errores.rubro && <p className="error">{errores.rubro}</p>}
      </fieldset>

      <div className="campo">
        <label htmlFor="np-cantidad">Cantidad de artículos</label>
        <input
          id="np-cantidad"
          type="number"
          inputMode="numeric"
          min={1}
          max={99}
          value={cantidad}
          onChange={(e) => setCantidad(e.target.value)}
        />
        {errores.cantidad_items && <p className="error">{errores.cantidad_items}</p>}
      </div>

      <div className="campo">
        <label htmlFor="np-descripcion">Detalles (opcional)</label>
        <textarea
          id="np-descripcion"
          rows={3}
          maxLength={500}
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          placeholder="Enlace, talla, color…"
        />
      </div>

      <p className="ayuda">
        El peso y el precio los pone el administrador al aprobar el producto.
      </p>

      {errores.general && <p className="error" role="alert">{errores.general}</p>}

      <div className="acciones-form">
        <button type="button" className="boton-secundario" onClick={onCancelar}>
          Cancelar
        </button>
        <button type="submit" className="boton-principal pequeno" disabled={enviando}>
          {enviando ? "Enviando..." : "Añadir"}
        </button>
      </div>

    </form>
  );
}
