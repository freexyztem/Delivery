import { useEffect, useState } from "react";

import { marcarMensajeLeido, type Mensaje } from "../Services/api";
import { fechaCorta } from "../Services/usuarios";


interface VentanaMensajesProps {
  accessToken: string;
  onRefreshToken: (accessToken: string) => void;
  mensajes: Mensaje[];
  onCerrar: () => void;

  // Avisa de cada mensaje que ya se vio (queda como leído).
  onLeido: (id: number) => void;
}


// Ventana emergente con los mensajes nuevos, como un slide: la flecha
// de la derecha pasa al siguiente y el botón de arriba la cierra.
export default function VentanaMensajes({
  accessToken,
  onRefreshToken,
  mensajes,
  onCerrar,
  onLeido,
}: VentanaMensajesProps) {

  const [indice, setIndice] = useState(0);

  const actual = mensajes[indice];


  // Cada mensaje se marca como leído al mostrarse.
  useEffect(() => {

    if (!actual) {
      return;
    }

    marcarMensajeLeido(accessToken, onRefreshToken, actual.id)
      .then(() => onLeido(actual.id))
      .catch(() => {
        // Si falla seguirá como nuevo; no se interrumpe la lectura.
      });

    // Solo cuando cambia el mensaje que se ve.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actual?.id]);


  useEffect(() => {

    function alPulsar(e: KeyboardEvent) {
      if (e.key === "Escape") onCerrar();
    }

    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);

  }, [onCerrar]);


  if (!actual) {
    return null;
  }

  const hayMas = indice < mensajes.length - 1;

  return (
    <div className="ventana-fondo" role="presentation">

      <div
        className="ventana-mensajes"
        role="dialog"
        aria-modal="true"
        aria-label="Mensajes nuevos"
      >

        <header>
          <span className="suave">
            Mensaje {indice + 1} de {mensajes.length}
          </span>
          <button
            type="button"
            className="ventana-cerrar"
            aria-label="Cerrar"
            onClick={onCerrar}
          >
            ✕
          </button>
        </header>

        <div className="ventana-cuerpo">
          <strong>{actual.remitente_nombre}</strong>
          <span className="suave">{fechaCorta(actual.creado_en)}</span>
          {actual.imagen && (
            <img className="mensaje-imagen" src={actual.imagen} alt="Imagen del mensaje" />
          )}
          {actual.texto && <p>{actual.texto}</p>}
        </div>

        <footer>
          <div className="ventana-puntos" aria-hidden="true">
            {mensajes.map((m, i) => (
              <span key={m.id} className={i === indice ? "punto activo" : "punto"} />
            ))}
          </div>

          {hayMas && (
            <button
              type="button"
              className="ventana-siguiente"
              aria-label="Siguiente mensaje"
              onClick={() => setIndice(indice + 1)}
            >
              →
            </button>
          )}
        </footer>

      </div>

    </div>
  );
}
