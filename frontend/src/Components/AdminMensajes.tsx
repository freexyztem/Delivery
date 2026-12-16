import { useState } from "react";

import {
  ErrorDeValidacion,
  enviarMensaje,
  type Mensaje,
  type Usuario,
} from "../Services/api";
import { fechaCorta, nombreDe } from "../Services/usuarios";


const MAXIMO = 1000;


interface AdminMensajesProps {
  accessToken: string;
  onRefreshToken: (accessToken: string) => void;
  miId: number;
  usuarios: Usuario[];
  enviados: Mensaje[];
  onEnviado: () => void;
}


export default function AdminMensajes({
  accessToken,
  onRefreshToken,
  miId,
  usuarios,
  enviados,
  onEnviado,
}: AdminMensajesProps) {

  const posibles = usuarios.filter((u) => u.rol !== "admin" && u.is_active);

  const [seleccion, setSeleccion] = useState<number[]>([]);
  const [texto, setTexto] = useState("");
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState(false);


  function alternar(id: number) {
    setSeleccion(
      seleccion.includes(id)
        ? seleccion.filter((x) => x !== id)
        : [...seleccion, id]
    );
  }

  function elegirGrupo(rol: "cliente" | "staff") {
    setSeleccion(posibles.filter((u) => u.rol === rol).map((u) => u.id));
  }


  async function enviar() {

    setError("");
    setAviso("");

    if (seleccion.length === 0) {
      setError("Elige al menos un destinatario.");
      return;
    }

    if (!texto.trim()) {
      setError("Escribe un mensaje.");
      return;
    }

    setEnviando(true);

    try {

      const { enviados: cantidad } = await enviarMensaje(
        accessToken,
        onRefreshToken,
        { destinatarios: seleccion, texto }
      );

      setAviso(
        cantidad === 1
          ? "Mensaje enviado a 1 usuario."
          : `Mensaje enviado a ${cantidad} usuarios.`
      );
      setTexto("");
      setSeleccion([]);
      onEnviado();

    } catch (e) {

      setError(
        e instanceof ErrorDeValidacion
          ? Object.values(e.campos)[0]
          : "No se pudo enviar el mensaje."
      );

    } finally {

      setEnviando(false);

    }
  }


  const propios = enviados.filter((m) => m.remitente === miId);


  return (
    <div className="admin-mensajes">

      <article className="tarjeta-admin">

        <h3>Nuevo mensaje</h3>

        <div className="filtros">
          <button type="button" className="filtro" onClick={() => elegirGrupo("cliente")}>
            Todos los clientes
          </button>
          <button type="button" className="filtro" onClick={() => elegirGrupo("staff")}>
            Todo el staff
          </button>
          <button type="button" className="filtro" onClick={() => setSeleccion([])}>
            Ninguno
          </button>
        </div>

        <ul className="destinatarios">
          {posibles.map((u) => (
            <li key={u.id}>
              <label>
                <input
                  type="checkbox"
                  checked={seleccion.includes(u.id)}
                  onChange={() => alternar(u.id)}
                />
                {nombreDe(u)}
                <span className="suave"> · {u.rol === "staff" ? "staff" : "cliente"}</span>
              </label>
            </li>
          ))}
        </ul>

        <label htmlFor="texto-mensaje" className="etiqueta">Mensaje</label>
        <textarea
          id="texto-mensaje"
          rows={4}
          maxLength={MAXIMO}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <p className="ayuda">{texto.length}/{MAXIMO}</p>

        {error && <p className="error" role="alert">{error}</p>}
        {aviso && <p className="aviso-guardado" role="status">{aviso}</p>}

        <button
          type="button"
          className="boton-principal"
          disabled={enviando}
          onClick={enviar}
        >
          {enviando ? "Enviando..." : `Enviar${seleccion.length ? ` a ${seleccion.length}` : ""}`}
        </button>

      </article>

      <article className="tarjeta-admin">

        <h3>Enviados</h3>

        {propios.length === 0 && <p className="suave">Aún no has enviado mensajes.</p>}

        <ul>
          {propios.slice(0, 30).map((m) => (
            <li key={m.id} className="fila-admin">
              <div className="fila-datos">
                <strong>{m.destinatario_nombre}</strong>
                <span>{m.texto}</span>
                <span className="suave">
                  {fechaCorta(m.creado_en)} · {m.leido ? "leído" : "sin leer"}
                </span>
              </div>
            </li>
          ))}
        </ul>

      </article>

    </div>
  );
}
