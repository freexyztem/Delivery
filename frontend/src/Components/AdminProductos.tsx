import { useState } from "react";

import {
  ErrorDeValidacion,
  actualizarEnvio,
  type DatosEnvio,
  type Envio,
  type Producto,
  type Tarifa,
  type Usuario,
  type Viaje,
} from "../Services/api";
import { textoDeCategoria } from "../Services/categorias";
import { ETAPAS, formatearFecha } from "../Services/etapas";
import { nombreDe } from "../Services/usuarios";
import Dinero from "./Dinero";
import IconoCategoria from "./IconoCategoria";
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
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState<number | null>(null);
  const [abierto, setAbierto] = useState<number | null>(null);
  const [anadiendo, setAnadiendo] = useState(false);

  const pendientes = envios.filter((envio) => !envio.aprobado).length;


  async function cambiar(envio: Envio, datos: DatosEnvio) {

    setOcupado(envio.id);
    setError("");

    try {

      onCambio(
        await actualizarEnvio(accessToken, onRefreshToken, envio.id, datos)
      );

      setAbierto(null);

    } catch (e) {

      setError(
        e instanceof ErrorDeValidacion
          ? Object.values(e.campos)[0]
          : "No se pudo guardar el cambio."
      );

    } finally {

      setOcupado(null);

    }
  }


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

      {error && <p className="error" role="alert">{error}</p>}

      {grupos.length === 0 && (
        <p className="vacio">
          {soloPendientes ? "No hay productos por aprobar." : "Aún no hay productos."}
        </p>
      )}

      {grupos.map(({ viaje, envios: lista }) => (

        <article key={viaje.id} className="tarjeta-admin">

          <h3>{formatearFecha(viaje.fecha)}</h3>

          <ul>

            {lista.map((envio) => {

              const producto = productos.find((p) => p.id === envio.producto);
              const cliente = usuarios.find((u) => u.id === envio.cliente);
              const desplegado = abierto === envio.id;

              return (

                <li key={envio.id} className="fila-producto">

                  <div className="fila-admin">

                    <span className="icono-producto" aria-hidden="true">
                      <IconoCategoria categoria={producto?.rubro ?? "OTROS"} />
                    </span>

                    <div className="fila-datos">

                      <strong>{producto?.nombre ?? "Producto"}</strong>

                      <span className="suave">
                        {cliente ? nombreDe(cliente) : "Cliente"} ·{" "}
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

                    </div>

                    <div className="fila-acciones">

                      {envio.aprobado && (
                        <select
                          aria-label={`Estado de ${producto?.nombre ?? "producto"}`}
                          value={envio.estado_entrega}
                          disabled={ocupado === envio.id}
                          onChange={(e) =>
                            cambiar(envio, { estado_entrega: e.target.value })
                          }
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
                        onClick={() => setAbierto(desplegado ? null : envio.id)}
                      >
                        {envio.aprobado ? "Precio" : "Revisar"}
                      </button>

                    </div>

                  </div>

                  {desplegado && (
                    <FormularioPrecio
                      envio={envio}
                      producto={producto}
                      tarifas={tarifas}
                      guardando={ocupado === envio.id}
                      onGuardar={(datos) => cambiar(envio, datos)}
                    />
                  )}

                </li>

              );

            })}

          </ul>

        </article>

      ))}

    </div>
  );
}
