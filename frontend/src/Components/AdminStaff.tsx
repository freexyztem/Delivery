import { useState } from "react";

import {
  ErrorDeValidacion,
  asignarStaff,
  quitarStaff,
  type AsignacionStaff,
  type Usuario,
  type Viaje,
} from "../Services/api";
import { formatearFecha } from "../Services/etapas";
import { ROLES_STAFF, nombreDe } from "../Services/usuarios";


interface AdminStaffProps {
  accessToken: string;
  onRefreshToken: (accessToken: string) => void;
  viajes: Viaje[];
  usuarios: Usuario[];
  asignaciones: AsignacionStaff[];
  onAsignada: (asignacion: AsignacionStaff) => void;
  onQuitada: (id: number) => void;
}


export default function AdminStaff({
  accessToken,
  onRefreshToken,
  viajes,
  usuarios,
  asignaciones,
  onAsignada,
  onQuitada,
}: AdminStaffProps) {

  const personal = usuarios.filter(
    (u) => u.rol === "staff" && u.is_active
  );

  // Selección de cada viaje (persona y rol) antes de asignar.
  const [elegido, setElegido] = useState<
    Record<number, { usuario: string; rol: string }>
  >({});
  const [error, setError] = useState("");


  async function asignar(viajeId: number) {

    const seleccion = elegido[viajeId];

    if (!seleccion?.usuario) {
      setError("Elige a quién asignar.");
      return;
    }

    setError("");

    try {

      onAsignada(
        await asignarStaff(accessToken, onRefreshToken, {
          viaje: viajeId,
          usuario: Number(seleccion.usuario),
          rol: seleccion.rol || ROLES_STAFF[0].valor,
        })
      );

      setElegido({ ...elegido, [viajeId]: { usuario: "", rol: seleccion.rol } });

    } catch (e) {

      setError(
        e instanceof ErrorDeValidacion
          ? Object.values(e.campos)[0]
          : "No se pudo asignar."
      );

    }
  }


  async function quitar(id: number) {

    setError("");

    try {

      await quitarStaff(accessToken, onRefreshToken, id);
      onQuitada(id);

    } catch {

      setError("No se pudo quitar la asignación.");

    }
  }


  const ordenados = [...viajes].sort((a, b) => b.fecha.localeCompare(a.fecha));


  return (
    <div className="admin-staff">

      {personal.length === 0 && (
        <p className="vacio">
          Aún no hay usuarios de staff. Créalos en el panel de Django
          marcando "Es staff".
        </p>
      )}

      {error && <p className="error" role="alert">{error}</p>}

      {ordenados.map((viaje) => {

        const delViaje = asignaciones.filter((a) => a.viaje === viaje.id);
        const seleccion = elegido[viaje.id] ?? { usuario: "", rol: "" };

        return (

          <article key={viaje.id} className="tarjeta-admin">

            <h3>{formatearFecha(viaje.fecha)}</h3>

            {delViaje.length === 0 && (
              <p className="suave">Sin staff asignado.</p>
            )}

            <ul>
              {delViaje.map((asignacion) => {

                const persona = usuarios.find((u) => u.id === asignacion.usuario);
                const rol = ROLES_STAFF.find((r) => r.valor === asignacion.rol);

                return (
                  <li key={asignacion.id} className="fila-admin">

                    <div className="fila-datos">
                      <strong>{persona ? nombreDe(persona) : "Usuario"}</strong>
                      <span className="suave">{rol?.texto ?? asignacion.rol}</span>
                    </div>

                    <button
                      type="button"
                      className="boton-secundario"
                      onClick={() => quitar(asignacion.id)}
                    >
                      Quitar
                    </button>

                  </li>
                );

              })}
            </ul>

            {personal.length > 0 && (
              <div className="asignar">

                <select
                  aria-label="Persona"
                  value={seleccion.usuario}
                  onChange={(e) =>
                    setElegido({
                      ...elegido,
                      [viaje.id]: { ...seleccion, usuario: e.target.value },
                    })
                  }
                >
                  <option value="">Persona…</option>
                  {personal.map((u) => (
                    <option key={u.id} value={u.id}>
                      {nombreDe(u)}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Rol"
                  value={seleccion.rol || ROLES_STAFF[0].valor}
                  onChange={(e) =>
                    setElegido({
                      ...elegido,
                      [viaje.id]: { ...seleccion, rol: e.target.value },
                    })
                  }
                >
                  {ROLES_STAFF.map((r) => (
                    <option key={r.valor} value={r.valor}>
                      {r.texto}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  className="boton-principal pequeno"
                  onClick={() => asignar(viaje.id)}
                >
                  Asignar
                </button>

              </div>
            )}

          </article>

        );

      })}

    </div>
  );
}
