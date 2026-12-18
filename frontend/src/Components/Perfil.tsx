import { useEffect, useRef, useState, type FormEvent } from "react";

import {
  ErrorDeValidacion,
  guardarPerfil,
  type Moneda,
  type UsuarioActual,
} from "../Services/api";


const LADO_FOTO = 256;


// Reduce la imagen elegida a un cuadrado pequeño (JPEG) para
// que pese pocos KB y se pueda guardar con el resto del perfil.
function reducirFoto(archivo: File): Promise<string> {

  return new Promise((resolve, reject) => {

    const url = URL.createObjectURL(archivo);
    const imagen = new Image();

    imagen.onload = () => {

      const lado = Math.min(imagen.width, imagen.height);
      const lienzo = document.createElement("canvas");

      lienzo.width = LADO_FOTO;
      lienzo.height = LADO_FOTO;

      lienzo
        .getContext("2d")!
        .drawImage(
          imagen,
          (imagen.width - lado) / 2,
          (imagen.height - lado) / 2,
          lado,
          lado,
          0,
          0,
          LADO_FOTO,
          LADO_FOTO
        );

      URL.revokeObjectURL(url);
      resolve(lienzo.toDataURL("image/jpeg", 0.85));
    };

    imagen.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("No se pudo leer la imagen"));
    };

    imagen.src = url;
  });
}


function inicialesDe(nombre: string, apellido: string, usuario: string) {

  const n = nombre.trim();
  const a = apellido.trim();

  return n && a
    ? `${n[0]}${a[0]}`.toUpperCase()
    : usuario.slice(0, 2).toUpperCase();
}


interface PerfilProps {
  perfil: UsuarioActual;
  accessToken: string;
  onRefreshToken: (accessToken: string) => void;
  onGuardado: (perfil: UsuarioActual) => void;
  onVolver: () => void;

  // Abierto desde un importe: se lleva al usuario a la moneda.
  enfocarMoneda: boolean;
}


export default function Perfil({
  perfil,
  accessToken,
  onRefreshToken,
  onGuardado,
  onVolver,
  enfocarMoneda,
}: PerfilProps) {

  const [nombre, setNombre] = useState(perfil.first_name);
  const [apellido, setApellido] = useState(perfil.last_name);
  const [email, setEmail] = useState(perfil.email);
  const [telefono, setTelefono] = useState(perfil.telefono);
  const [foto, setFoto] = useState(perfil.foto);
  const [moneda, setMoneda] = useState<Moneda>(perfil.moneda);
  const [avisos, setAvisos] = useState(perfil.avisos_emergentes);

  const [errores, setErrores] = useState<Record<string, string>>({});
  const [mensaje, setMensaje] = useState("");
  const [guardando, setGuardando] = useState(false);

  const seccionMoneda = useRef<HTMLFieldSetElement>(null);


  useEffect(() => {

    if (enfocarMoneda) {
      seccionMoneda.current?.scrollIntoView({ block: "center" });
      seccionMoneda.current?.focus();
    }

  }, [enfocarMoneda]);


  async function alElegirFoto(archivo: File | undefined) {

    if (!archivo) {
      return;
    }

    try {
      setFoto(await reducirFoto(archivo));
      setErrores({ ...errores, foto: "" });
    } catch {
      setErrores({ ...errores, foto: "Elige una imagen válida." });
    }
  }


  async function alGuardar(evento: FormEvent) {

    evento.preventDefault();

    setGuardando(true);
    setErrores({});
    setMensaje("");

    try {

      const actualizado = await guardarPerfil(
        accessToken,
        onRefreshToken,
        {
          first_name: nombre.trim(),
          last_name: apellido.trim(),
          email: email.trim(),
          telefono: telefono.trim(),
          foto,
          moneda,
          avisos_emergentes: avisos,
        }
      );

      onGuardado(actualizado);
      setMensaje("Cambios guardados.");

    } catch (error) {

      if (error instanceof ErrorDeValidacion) {
        setErrores(error.campos);
      } else {
        setMensaje("No se pudo guardar. Inténtalo de nuevo.");
      }

    } finally {

      setGuardando(false);

    }
  }


  return (
    <section className="perfil">

      <button type="button" className="volver" onClick={onVolver}>
        ← Volver
      </button>

      <h1 className="titulo-viajes">
        <span>Mi</span>
        <strong>Perfil</strong>
      </h1>

      <form onSubmit={alGuardar} noValidate>

        <div className="perfil-foto">

          <span className="avatar avatar-grande" aria-hidden="true">
            {foto
              ? <img src={foto} alt="" />
              : inicialesDe(nombre, apellido, perfil.username)}
          </span>

          <div className="perfil-foto-acciones">

            <label className="boton-secundario">
              Subir foto
              <input
                type="file"
                accept="image/*"
                onChange={(e) => alElegirFoto(e.target.files?.[0])}
              />
            </label>

            {foto && (
              <button
                type="button"
                className="boton-secundario"
                onClick={() => setFoto("")}
              >
                Quitar foto
              </button>
            )}

          </div>

        </div>

        {errores.foto && <p className="error" role="alert">{errores.foto}</p>}

        <p className="ayuda">
          Sin foto se muestran tus iniciales (nombre y apellido).
        </p>

        <div className="campo">
          <label htmlFor="perfil-nombre">Nombre</label>
          <input
            id="perfil-nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            autoComplete="given-name"
          />
          {errores.first_name && <p className="error">{errores.first_name}</p>}
        </div>

        <div className="campo">
          <label htmlFor="perfil-apellido">Apellido</label>
          <input
            id="perfil-apellido"
            value={apellido}
            onChange={(e) => setApellido(e.target.value)}
            autoComplete="family-name"
          />
          {errores.last_name && <p className="error">{errores.last_name}</p>}
        </div>

        <div className="campo">
          <label htmlFor="perfil-email">Correo electrónico</label>
          <input
            id="perfil-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
          {errores.email && <p className="error">{errores.email}</p>}
        </div>

        <div className="campo">
          <label htmlFor="perfil-telefono">Teléfono</label>
          <input
            id="perfil-telefono"
            type="tel"
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            autoComplete="tel"
          />
          {errores.telefono && <p className="error">{errores.telefono}</p>}
        </div>

        <fieldset
          className="campo moneda-opciones"
          ref={seccionMoneda}
          tabIndex={-1}
        >
          <legend>Ver los importes en</legend>

          <label>
            <input
              type="radio"
              name="moneda"
              checked={moneda === "USD"}
              onChange={() => setMoneda("USD")}
            />
            Dólares (USD)
          </label>

          <label>
            <input
              type="radio"
              name="moneda"
              checked={moneda === "HNL"}
              onChange={() => setMoneda("HNL")}
            />
            Lempiras (HNL)
          </label>

          <p className="ayuda">
            Los lempiras se calculan con el tipo de cambio de cada viaje.
          </p>

          {errores.moneda && <p className="error">{errores.moneda}</p>}
        </fieldset>

        <div className="campo">
          <label className="casilla">
            <input
              type="checkbox"
              checked={avisos}
              onChange={(e) => setAvisos(e.target.checked)}
            />
            Mostrar los mensajes nuevos en una ventana emergente al iniciar sesión
          </label>
        </div>

        {mensaje && (
          <p className="aviso-guardado" role="status">{mensaje}</p>
        )}

        <button type="submit" className="boton-principal" disabled={guardando}>
          {guardando ? "Guardando..." : "Guardar cambios"}
        </button>

      </form>

    </section>
  );
}
