import { useCallback, useEffect, useState } from "react";

import {
  obtenerCambios,
  type OnRefresh,
  type RegistroCambio,
  type Usuario,
} from "../Services/api";
import { nombreDe } from "../Services/usuarios";


interface AdminCambiosProps {
  accessToken: string;
  onRefreshToken: OnRefresh;
  usuarios: Usuario[];
}


export default function AdminCambios({
  accessToken,
  onRefreshToken,
  usuarios,
}: AdminCambiosProps) {

  const [filas, setFilas] = useState<RegistroCambio[]>([]);
  const [usuario, setUsuario] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {

    try {

      setError("");
      setFilas(
        await obtenerCambios(accessToken, onRefreshToken, {
          usuario: usuario || undefined,
          limit: 200,
        })
      );

    } catch {

      setError("No se pudo cargar el registro de cambios.");

    } finally {

      setCargando(false);

    }
  }, [accessToken, onRefreshToken, usuario]);

  useEffect(() => {
    const id = window.setTimeout(cargar, 0);
    return () => window.clearTimeout(id);
  }, [cargar]);

  return (
    <div className="admin-cambios">

      <div className="campo">
        <label htmlFor="filtro-cambios">Usuario</label>
        <select
          id="filtro-cambios"
          value={usuario}
          onChange={(e) => setUsuario(Number(e.target.value))}
        >
          <option value={0}>Todos</option>
          {usuarios.map((u) => (
            <option key={u.id} value={u.id}>{nombreDe(u)}</option>
          ))}
        </select>
      </div>

      {error && <p className="error" role="alert">{error}</p>}
      {cargando && <p>Cargando...</p>}
      {!cargando && !error && filas.length === 0 && (
        <p className="vacio">Aún no hay cambios registrados.</p>
      )}

      {filas.map((f) => (
        <article key={f.id} className="tarjeta-admin registro-cambio">
          <header>
            <strong>{f.usuario_nombre || "Sistema"}</strong>
            <time dateTime={f.momento}>
              {new Date(f.momento).toLocaleString("es")}
            </time>
          </header>
          <div>
            {f.accion_texto} · {f.entidad}: <strong>{f.objeto}</strong>
          </div>
          {f.detalle && <pre>{f.detalle}</pre>}
        </article>
      ))}

    </div>
  );
}
