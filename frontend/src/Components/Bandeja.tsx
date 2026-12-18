import { useEffect, useState } from "react";

import {
  borrarMensaje,
  marcarMensajeLeido,
  obtenerMensajes,
  type Mensaje,
} from "../Services/api";
import { fechaCorta } from "../Services/usuarios";
import Cargando from "./Cargando";


interface BandejaProps {
  accessToken: string;
  onRefreshToken: (accessToken: string) => void;
  miId: number;
  onVolver: () => void;

  // Avisa a la aplicación de cuántos mensajes quedan sin leer.
  onNoLeidos: (cantidad: number) => void;
}


export default function Bandeja({
  accessToken,
  onRefreshToken,
  miId,
  onVolver,
  onNoLeidos,
}: BandejaProps) {

  const [mensajes, setMensajes] = useState<Mensaje[] | null>(null);
  const [error, setError] = useState("");


  useEffect(() => {

    obtenerMensajes(accessToken, onRefreshToken)
      .then((lista) => setMensajes(lista.filter((m) => m.destinatario === miId)))
      .catch(() => setError("No se pudieron cargar los mensajes."));

    // Solo al abrir la bandeja.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  async function leer(mensaje: Mensaje) {

    if (mensaje.leido || !mensajes) {
      return;
    }

    try {

      await marcarMensajeLeido(accessToken, onRefreshToken, mensaje.id);

      const actualizados = mensajes.map((m) =>
        m.id === mensaje.id ? { ...m, leido: true } : m
      );

      setMensajes(actualizados);
      onNoLeidos(actualizados.filter((m) => !m.leido).length);

    } catch {

      setError("No se pudo marcar el mensaje como leído.");

    }
  }


  async function borrar(mensaje: Mensaje) {

    if (!mensajes) {
      return;
    }

    try {

      await borrarMensaje(accessToken, onRefreshToken, mensaje.id);

      const restantes = mensajes.filter((m) => m.id !== mensaje.id);

      setMensajes(restantes);
      onNoLeidos(restantes.filter((m) => !m.leido).length);

    } catch {

      setError("No se pudo borrar el mensaje.");

    }
  }


  return (
    <section className="perfil bandeja">

      <button type="button" className="volver" onClick={onVolver}>
        ← Volver
      </button>

      <h1 className="titulo-viajes">
        <span>Mis</span>
        <strong>Mensajes</strong>
      </h1>

      {error && <p className="error" role="alert">{error}</p>}

      {mensajes === null && !error && <Cargando mensaje="Cargando mensajes..." />}

      {mensajes?.length === 0 && (
        <p className="vacio">No tienes mensajes.</p>
      )}

      <ul className="lista-mensajes">
        {mensajes?.map((m) => (
          <li key={m.id}>
            <button
              type="button"
              className={m.leido ? "mensaje" : "mensaje nuevo"}
              onClick={() => leer(m)}
            >
              <span className="mensaje-cabecera">
                <strong>{m.remitente_nombre}</strong>
                <span className="suave">{fechaCorta(m.creado_en)}</span>
              </span>
              {m.imagen && (
                <img className="mensaje-imagen" src={m.imagen} alt="Imagen del mensaje" />
              )}
              {m.texto && <span className="mensaje-texto">{m.texto}</span>}
              {!m.leido && <span className="mensaje-aviso">Toca para marcar como leído</span>}
            </button>
            <button
              type="button"
              className="boton-peligro pequeno"
              onClick={() => borrar(m)}
            >
              Borrar
            </button>
          </li>
        ))}
      </ul>

    </section>
  );
}
