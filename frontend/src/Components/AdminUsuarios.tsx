import { useState, type FormEvent } from "react";

import {
  ErrorDeValidacion,
  crearUsuario,
  type Rol,
  type Usuario,
} from "../Services/api";
import { nombreDe } from "../Services/usuarios";


const ROLES: { valor: Rol; texto: string }[] = [
  { valor: "cliente", texto: "Cliente" },
  { valor: "staff", texto: "Staff" },
  { valor: "admin", texto: "Administrador" },
];

const TEXTO_ROL: Record<string, string> = {
  cliente: "Cliente",
  staff: "Staff",
  admin: "Administrador",
};


// Contraseña aleatoria con letras y números, fácil de dictar.
function generarClave(): string {

  const letras = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint32Array(12);

  crypto.getRandomValues(bytes);

  return Array.from(bytes, (b) => letras[b % letras.length]).join("");
}


interface AdminUsuariosProps {
  accessToken: string;
  onRefreshToken: (accessToken: string) => void;
  usuarios: Usuario[];
  onCreado: (usuario: Usuario) => void;
}


export default function AdminUsuarios({
  accessToken,
  onRefreshToken,
  usuarios,
  onCreado,
}: AdminUsuariosProps) {

  const [formulario, setFormulario] = useState(false);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rol, setRol] = useState<Rol>("cliente");
  const [nombre, setNombre] = useState("");
  const [apellido, setApellido] = useState("");
  const [email, setEmail] = useState("");
  const [telefono, setTelefono] = useState("");

  const [errores, setErrores] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);

  // Se muestra una sola vez para que el administrador se la entregue.
  const [creado, setCreado] = useState<{ username: string; password: string } | null>(null);


  function limpiar() {
    setUsername("");
    setPassword("");
    setRol("cliente");
    setNombre("");
    setApellido("");
    setEmail("");
    setTelefono("");
    setErrores({});
  }


  async function alEnviar(evento: FormEvent) {

    evento.preventDefault();

    const nuevos: Record<string, string> = {};

    if (!username.trim()) nuevos.username = "Escribe el usuario.";
    if (!password) nuevos.password = "Escribe o genera una contraseña.";

    setErrores(nuevos);

    if (Object.keys(nuevos).length > 0) {
      return;
    }

    setEnviando(true);

    try {

      const usuario = await crearUsuario(accessToken, onRefreshToken, {
        username: username.trim(),
        password,
        rol,
        first_name: nombre.trim(),
        last_name: apellido.trim(),
        email: email.trim(),
        telefono: telefono.trim(),
      });

      onCreado(usuario);
      setCreado({ username: usuario.username, password });
      setFormulario(false);
      limpiar();

    } catch (e) {

      setErrores(
        e instanceof ErrorDeValidacion
          ? e.campos
          : { general: "No se pudo crear el usuario." }
      );

    } finally {

      setEnviando(false);

    }
  }


  const campo = (
    id: string,
    etiqueta: string,
    valor: string,
    cambiar: (v: string) => void,
    opciones: { tipo?: string; autoComplete?: string } = {}
  ) => (
    <div className="campo">
      <label htmlFor={`nu-${id}`}>{etiqueta}</label>
      <input
        id={`nu-${id}`}
        type={opciones.tipo ?? "text"}
        value={valor}
        autoComplete={opciones.autoComplete ?? "off"}
        onChange={(e) => cambiar(e.target.value)}
      />
      {errores[id] && <p className="error">{errores[id]}</p>}
    </div>
  );


  return (
    <div className="admin-usuarios">

      {creado && (
        <article className="tarjeta-admin aviso-creado" role="status">
          <h3>Usuario creado</h3>
          <p>
            Entrega estos datos a la persona. La contraseña no se vuelve a mostrar.
          </p>
          <p>
            Usuario: <strong>{creado.username}</strong>
            <br />
            Contraseña: <strong className="clave">{creado.password}</strong>
          </p>
          <button
            type="button"
            className="boton-secundario"
            onClick={() => setCreado(null)}
          >
            Entendido
          </button>
        </article>
      )}

      {!formulario && (
        <div className="filtros">
          <button
            type="button"
            className="filtro anadir"
            onClick={() => {
              setCreado(null);
              setFormulario(true);
            }}
          >
            + Nuevo usuario
          </button>
        </div>
      )}

      {formulario && (
        <form className="tarjeta-admin" onSubmit={alEnviar} noValidate>

          <h3>Nuevo usuario</h3>

          <fieldset className="campo moneda-opciones">
            <legend>Rol</legend>
            {ROLES.map((r) => (
              <label key={r.valor}>
                <input
                  type="radio"
                  name="rol"
                  checked={rol === r.valor}
                  onChange={() => setRol(r.valor)}
                />
                {r.texto}
              </label>
            ))}
            {rol === "admin" && (
              <p className="ayuda">
                Un administrador puede verlo y cambiarlo todo, incluidos los
                precios y las ganancias.
              </p>
            )}
          </fieldset>

          {campo("username", "Usuario", username, setUsername)}

          <div className="campo">
            <label htmlFor="nu-password">Contraseña</label>
            <div className="con-boton">
              <input
                id="nu-password"
                value={password}
                autoComplete="off"
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="boton-secundario"
                onClick={() => setPassword(generarClave())}
              >
                Generar
              </button>
            </div>
            {errores.password && <p className="error">{errores.password}</p>}
          </div>

          {campo("first_name", "Nombre", nombre, setNombre)}
          {campo("last_name", "Apellido", apellido, setApellido)}
          {campo("email", "Correo electrónico", email, setEmail, { tipo: "email" })}
          {campo("telefono", "Teléfono", telefono, setTelefono, { tipo: "tel" })}

          {errores.rol && <p className="error">{errores.rol}</p>}
          {errores.general && <p className="error" role="alert">{errores.general}</p>}

          <div className="acciones-form">
            <button
              type="button"
              className="boton-secundario"
              onClick={() => {
                setFormulario(false);
                limpiar();
              }}
            >
              Cancelar
            </button>
            <button type="submit" className="boton-principal pequeno" disabled={enviando}>
              {enviando ? "Creando..." : "Crear usuario"}
            </button>
          </div>

        </form>
      )}

      <article className="tarjeta-admin">

        <h3>Usuarios ({usuarios.length})</h3>

        <ul>
          {usuarios.map((u) => (
            <li key={u.id} className="fila-admin">
              <div className="fila-datos">
                <strong>{nombreDe(u)}</strong>
                <span className="suave">
                  {u.username} · {TEXTO_ROL[u.rol]}
                  {u.is_active ? "" : " · inactivo"}
                </span>
              </div>
            </li>
          ))}
        </ul>

      </article>

    </div>
  );
}
