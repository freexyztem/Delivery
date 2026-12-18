import { useCallback, useEffect, useState, type FormEvent } from "react";

import {
  ErrorDeValidacion,
  actualizarUsuario,
  crearUsuario,
  eliminarUsuario,
  obtenerConexiones,
  type Conexion,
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


type FiltroRol = "todos" | Rol;

const FILTROS: { id: FiltroRol; texto: string }[] = [
  { id: "todos", texto: "Todos" },
  { id: "cliente", texto: "Clientes" },
  { id: "staff", texto: "Staff" },
  { id: "admin", texto: "Administradores" },
];


interface AdminUsuariosProps {
  accessToken: string;
  onRefreshToken: (accessToken: string) => void;
  usuarios: Usuario[];
  miId: number;
  onCreado: (usuario: Usuario) => void;
  onActualizado: (usuario: Usuario) => void;
  onEliminado: (id: number) => void;
}


export default function AdminUsuarios({
  accessToken,
  onRefreshToken,
  usuarios,
  miId,
  onCreado,
  onActualizado,
  onEliminado,
}: AdminUsuariosProps) {

  const [filtro, setFiltro] = useState<FiltroRol>("todos");
  const [enLinea, setEnLinea] = useState<Conexion[]>([]);
  const [historial, setHistorial] = useState<Conexion[]>([]);
  const [verHistorial, setVerHistorial] = useState(false);

  const cargarConexiones = useCallback(async () => {
    try {
      setEnLinea(await obtenerConexiones(accessToken, onRefreshToken, { enLinea: true }));
      if (verHistorial) {
        setHistorial(await obtenerConexiones(accessToken, onRefreshToken, { limit: 100 }));
      }
    } catch {
      // Es informativo: si falla se reintenta en el siguiente ciclo.
    }
  }, [accessToken, onRefreshToken, verHistorial]);

  useEffect(() => {
    const inicio = window.setTimeout(cargarConexiones, 0);
    const id = window.setInterval(cargarConexiones, 30000);
    return () => {
      window.clearTimeout(inicio);
      window.clearInterval(id);
    };
  }, [cargarConexiones]);

  const [editando, setEditando] = useState<number | null>(null);
  const [borrando, setBorrando] = useState<number | null>(null);
  const [avisoLista, setAvisoLista] = useState("");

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


  async function cambiarActivo(u: Usuario) {

    setAvisoLista("");

    try {
      onActualizado(
        await actualizarUsuario(accessToken, onRefreshToken, u.id, {
          is_active: !u.is_active,
        })
      );
    } catch (e) {
      setAvisoLista(
        e instanceof ErrorDeValidacion
          ? Object.values(e.campos)[0]
          : "No se pudo cambiar el estado de la cuenta."
      );
    }
  }


  async function borrar(u: Usuario) {

    setAvisoLista("");

    try {
      await eliminarUsuario(accessToken, onRefreshToken, u.id);
      onEliminado(u.id);
    } catch (e) {
      setAvisoLista(
        e instanceof Error && !e.message.startsWith("Error ")
          ? e.message
          : "No se pudo eliminar la cuenta."
      );
    } finally {
      setBorrando(null);
    }
  }


  const contar = (id: FiltroRol) =>
    id === "todos" ? usuarios.length : usuarios.filter((u) => u.rol === id).length;

  const visibles =
    filtro === "todos" ? usuarios : usuarios.filter((u) => u.rol === filtro);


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

      <section className="tarjeta-admin conectados" aria-label="Usuarios conectados">
        <h3>Conectados ahora ({enLinea.length})</h3>
        {enLinea.length === 0 && <p className="vacio">Nadie conectado.</p>}
        {enLinea.map((c) => (
          <div key={c.id} className="fila-conexion">
            <span className="punto-linea" aria-hidden="true" />
            <span>{c.usuario_nombre} <small>({TEXTO_ROL[c.rol] ?? c.rol})</small></span>
            <small>desde {new Date(c.inicio).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })}</small>
          </div>
        ))}
        <button
          type="button"
          className="boton-secundario"
          aria-expanded={verHistorial}
          onClick={() => setVerHistorial(!verHistorial)}
        >
          {verHistorial ? "Ocultar historial" : "Historial de conexiones"}
        </button>
        {verHistorial && (
          <div className="historial-conexiones">
            {historial.map((c) => (
              <div key={c.id} className="fila-conexion">
                <span className={c.en_linea ? "punto-linea" : "punto-linea apagado"} aria-hidden="true" />
                <span>{c.usuario_nombre}</span>
                <small>
                  {new Date(c.inicio).toLocaleString("es")}
                  <br />
                  {c.en_linea ? "en línea" : c.cerrada_en ? `salió ${new Date(c.cerrada_en).toLocaleString("es")}` : `último acceso ${new Date(c.ultimo_acceso).toLocaleString("es")}`}
                </small>
              </div>
            ))}
            {historial.length === 0 && <p className="vacio">Sin conexiones registradas.</p>}
          </div>
        )}
      </section>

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

      <div className="filtros" role="group" aria-label="Filtrar por tipo">
        {FILTROS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={filtro === f.id ? "filtro activo" : "filtro"}
            aria-pressed={filtro === f.id}
            onClick={() => setFiltro(f.id)}
          >
            {f.texto} ({contar(f.id)})
          </button>
        ))}
      </div>

      {avisoLista && <p className="error" role="alert">{avisoLista}</p>}

      <article className="tarjeta-admin">

        <h3>{FILTROS.find((f) => f.id === filtro)?.texto} ({visibles.length})</h3>

        {visibles.length === 0 && <p className="suave">No hay usuarios de este tipo.</p>}

        <ul>
          {visibles.map((u) => (
            <li key={u.id} className={u.is_active ? "fila-usuario" : "fila-usuario inactivo"}>

              <div className="fila-admin">
                <div className="fila-datos">
                  <strong>{nombreDe(u)}</strong>
                  <span className="suave">
                    {u.username} · {TEXTO_ROL[u.rol]}
                    {u.is_active ? "" : " · inactivo"}
                  </span>
                </div>
              </div>

              {editando === u.id ? (
                <EditarUsuario
                  usuario={u}
                  accessToken={accessToken}
                  onRefreshToken={onRefreshToken}
                  esYo={u.id === miId}
                  onGuardado={(nuevo) => {
                    onActualizado(nuevo);
                    setEditando(null);
                  }}
                  onCancelar={() => setEditando(null)}
                />
              ) : (
                <div className="acciones-usuario">
                  <button
                    type="button"
                    className="boton-secundario"
                    onClick={() => {
                      setBorrando(null);
                      setEditando(u.id);
                    }}
                  >
                    Editar
                  </button>
                  {u.id !== miId && (
                    <button
                      type="button"
                      className="boton-secundario"
                      onClick={() => cambiarActivo(u)}
                    >
                      {u.is_active ? "Desactivar" : "Activar"}
                    </button>
                  )}
                  {u.id !== miId &&
                    (borrando === u.id ? (
                      <>
                        <span>¿Eliminar?</span>
                        <button type="button" className="boton-secundario" onClick={() => setBorrando(null)}>
                          No
                        </button>
                        <button type="button" className="boton-peligro" onClick={() => borrar(u)}>
                          Sí, eliminar
                        </button>
                      </>
                    ) : (
                      <button type="button" className="boton-peligro" onClick={() => setBorrando(u.id)}>
                        Eliminar
                      </button>
                    ))}
                </div>
              )}

            </li>
          ))}
        </ul>

      </article>

    </div>
  );
}


interface EditarUsuarioProps {
  usuario: Usuario;
  accessToken: string;
  onRefreshToken: (accessToken: string) => void;
  esYo: boolean;
  onGuardado: (usuario: Usuario) => void;
  onCancelar: () => void;
}


function EditarUsuario({
  usuario,
  accessToken,
  onRefreshToken,
  esYo,
  onGuardado,
  onCancelar,
}: EditarUsuarioProps) {

  const [valores, setValores] = useState({
    username: usuario.username,
    first_name: usuario.first_name,
    last_name: usuario.last_name,
    email: usuario.email,
    telefono: usuario.telefono,
    password: "",
  });
  const [rol, setRol] = useState<Rol>(usuario.rol);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState(false);

  const campos: [keyof typeof valores, string, string?][] = [
    ["username", "Usuario"],
    ["first_name", "Nombre"],
    ["last_name", "Apellido"],
    ["email", "Correo electrónico", "email"],
    ["telefono", "Teléfono", "tel"],
    ["password", "Nueva contraseña (opcional)"],
  ];


  async function guardar(evento: FormEvent) {

    evento.preventDefault();
    setGuardando(true);
    setErrores({});

    const datos: Record<string, string> = {
      username: valores.username.trim(),
      first_name: valores.first_name.trim(),
      last_name: valores.last_name.trim(),
      email: valores.email.trim(),
      telefono: valores.telefono.trim(),
    };

    if (valores.password) datos.password = valores.password;
    if (!esYo) datos.rol = rol;

    try {

      onGuardado(
        await actualizarUsuario(accessToken, onRefreshToken, usuario.id, datos)
      );

    } catch (e) {

      setErrores(
        e instanceof ErrorDeValidacion
          ? e.campos
          : { general: "No se pudieron guardar los cambios." }
      );

    } finally {

      setGuardando(false);

    }
  }


  return (
    <form className="editar-usuario" onSubmit={guardar} noValidate>

      {!esYo && (
        <fieldset className="campo moneda-opciones">
          <legend>Rol</legend>
          {ROLES.map((r) => (
            <label key={r.valor}>
              <input
                type="radio"
                name={`rol-${usuario.id}`}
                checked={rol === r.valor}
                onChange={() => setRol(r.valor)}
              />
              {r.texto}
            </label>
          ))}
        </fieldset>
      )}

      {campos.map(([id, etiqueta, tipo]) => (
        <div className="campo" key={id}>
          <label htmlFor={`eu-${usuario.id}-${id}`}>{etiqueta}</label>
          <input
            id={`eu-${usuario.id}-${id}`}
            type={tipo ?? "text"}
            value={valores[id]}
            autoComplete="off"
            onChange={(e) => setValores({ ...valores, [id]: e.target.value })}
          />
          {errores[id] && <p className="error">{errores[id]}</p>}
        </div>
      ))}

      {errores.rol && <p className="error">{errores.rol}</p>}
      {errores.general && <p className="error" role="alert">{errores.general}</p>}

      <div className="acciones-form">
        <button type="button" className="boton-secundario" onClick={onCancelar}>
          Cancelar
        </button>
        <button type="submit" className="boton-principal pequeno" disabled={guardando}>
          {guardando ? "Guardando..." : "Guardar cambios"}
        </button>
      </div>

    </form>
  );
}
