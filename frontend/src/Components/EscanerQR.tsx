import { useEffect, useRef, useState, type FormEvent } from "react";
import jsQR from "jsqr";


export interface RespuestaEscaneo {
  ok: boolean;
  texto: string;
}


interface EscanerQRProps {
  titulo: string;
  // Recibe el código leído y devuelve qué mostrar al usuario.
  onCodigo: (codigo: string) => Promise<RespuestaEscaneo>;
  onCerrar: () => void;
}


// Cámara que lee códigos QR. También admite escribir el SKU a mano.
export default function EscanerQR({ titulo, onCodigo, onCerrar }: EscanerQRProps) {

  const video = useRef<HTMLVideoElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);

  // Evita procesar muchas veces el mismo QR mientras sigue a la vista.
  const ultimo = useRef({ codigo: "", hora: 0 });
  const alCodigo = useRef(onCodigo);

  const [errorCamara, setErrorCamara] = useState("");
  const [respuesta, setRespuesta] = useState<RespuestaEscaneo | null>(null);
  const [manual, setManual] = useState("");


  useEffect(() => {
    alCodigo.current = onCodigo;
  }, [onCodigo]);


  async function procesar(codigo: string) {

    try {
      setRespuesta(await alCodigo.current(codigo));
    } catch {
      setRespuesta({ ok: false, texto: "No se pudo marcar el producto." });
    }
  }


  useEffect(() => {

    let flujo: MediaStream | null = null;
    let temporizador = 0;
    let activo = true;

    async function iniciar() {

      if (!navigator.mediaDevices?.getUserMedia) {
        setErrorCamara(
          "Este navegador no permite usar la cámara. Escribe el código a mano."
        );
        return;
      }

      try {

        flujo = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });

        if (!activo) {
          flujo.getTracks().forEach((pista) => pista.stop());
          return;
        }

        const elemento = video.current;

        if (!elemento) return;

        elemento.srcObject = flujo;
        await elemento.play();

        temporizador = window.setInterval(leer, 200);

      } catch {

        setErrorCamara(
          "No se pudo abrir la cámara. Permite el acceso o escribe el código a mano."
        );

      }
    }


    function leer() {

      const elemento = video.current;
      const papel = lienzo.current;

      if (!elemento || !papel || elemento.videoWidth === 0) return;

      const escala = Math.min(1, 640 / elemento.videoWidth);
      papel.width = Math.round(elemento.videoWidth * escala);
      papel.height = Math.round(elemento.videoHeight * escala);

      const contexto = papel.getContext("2d", { willReadFrequently: true });

      if (!contexto) return;

      contexto.drawImage(elemento, 0, 0, papel.width, papel.height);

      const imagen = contexto.getImageData(0, 0, papel.width, papel.height);

      const lectura = jsQR(imagen.data, imagen.width, imagen.height, {
        inversionAttempts: "dontInvert",
      });

      if (!lectura?.data) return;

      const ahora = Date.now();

      if (
        lectura.data === ultimo.current.codigo &&
        ahora - ultimo.current.hora < 3000
      ) {
        return;
      }

      ultimo.current = { codigo: lectura.data, hora: ahora };
      procesar(lectura.data);
    }


    iniciar();

    return () => {
      activo = false;
      window.clearInterval(temporizador);
      flujo?.getTracks().forEach((pista) => pista.stop());
    };

  }, []);


  function enviarManual(evento: FormEvent) {

    evento.preventDefault();

    const codigo = manual.trim();

    if (!codigo) return;

    procesar(codigo);
    setManual("");
  }


  return (
    <div className="escaner" role="dialog" aria-modal="true" aria-label={titulo}>

      <div className="escaner-caja">

        <div className="escaner-cabecera">
          <strong>{titulo}</strong>
          <button type="button" className="boton-secundario" onClick={onCerrar}>
            Cerrar
          </button>
        </div>

        {errorCamara ? (
          <p className="error" role="alert">{errorCamara}</p>
        ) : (
          <div className="escaner-video">
            <video ref={video} playsInline muted />
            <span className="escaner-marco" aria-hidden="true" />
          </div>
        )}

        <canvas ref={lienzo} hidden />

        <p
          className={
            respuesta ? (respuesta.ok ? "escaner-ok" : "escaner-fallo") : "ayuda"
          }
          role="status"
        >
          {respuesta?.texto ?? "Apunta la cámara al QR de la etiqueta."}
        </p>

        <form className="escaner-manual" onSubmit={enviarManual}>
          <input
            aria-label="Código SKU"
            placeholder="O escribe el SKU (20261228-C0002-001)"
            value={manual}
            autoCapitalize="characters"
            onChange={(e) => setManual(e.target.value)}
          />
          <button type="submit" className="boton-principal pequeno">
            Marcar
          </button>
        </form>

      </div>

    </div>
  );
}
