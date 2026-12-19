import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import { API_URL, guardarRefresh } from "../Services/api";
import Cargando from "./Cargando";


interface LoginProps {
  onLogin: (accessToken: string) => void;
}


export default function Login({ onLogin }: LoginProps) {

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [verClave, setVerClave] = useState(false);

  const [cargando, setCargando] = useState(false);
  const [demora, setDemora] = useState(false);
  const [error, setError] = useState("");


  // Si tarda, avisar de que el servidor puede estar despertando.
  useEffect(() => {

    if (!cargando) {
      return;
    }

    const temporizador = setTimeout(() => setDemora(true), 5000);

    return () => clearTimeout(temporizador);

  }, [cargando]);


  async function handleSubmit(
    e: FormEvent<HTMLFormElement>
  ) {

    e.preventDefault();

    setError("");
    setDemora(false);
    setCargando(true);


    try {

      const response = await fetch(`${API_URL}token/`, {

        method: "POST",

        // Permitir recibir la cookie del backend
        credentials: "include",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          username,
          password,
        }),
      });


      if (!response.ok) {

        setError(
          response.status === 401
            ? "Usuario o contraseña incorrectos."
            : `El servidor respondió con un error (${response.status}). Inténtalo de nuevo.`
        );

        setCargando(false);
        return;
      }


      const data = await response.json();


      const { access, refresh } = data;


      // El refresh token permite renovar la sesión sin volver
      // a pedir la contraseña ni perderla al recargar la página.
      guardarRefresh(refresh);

      onLogin(access);

    } catch (error) {

      console.error(error);

      setError(
        "No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo."
      );

      setCargando(false);
    }
  }


  return (

    <section>

      <h2>Iniciar Sesión</h2>


      <form onSubmit={handleSubmit}>

        <div>

          <label htmlFor="username">
            Nombre de usuario:
          </label>

          <br />

          <input
            type="text"
            id="username"
            required
            name="username"
            value={username}
            onChange={(e) =>
              setUsername(e.target.value)
            }
          />

        </div>


        <div>

          <label htmlFor="password">
            Contraseña:
          </label>

          <br />

          <div className="campo-clave">
            <input
              type={verClave ? "text" : "password"}
              id="password"
              required
              name="password"
              value={password}
              onChange={(e) =>
                setPassword(e.target.value)
              }
            />
            <button
              type="button"
              className="ver-clave"
              aria-label={verClave ? "Ocultar contraseña" : "Mostrar contraseña"}
              aria-pressed={verClave}
              onClick={() => setVerClave(!verClave)}
            >
              {verClave ? "Ocultar" : "Mostrar"}
            </button>
          </div>

        </div>


        <div>

          <button type="submit" disabled={cargando}>
            {cargando ? "Cargando..." : "Iniciar Sesión"}
          </button>

        </div>

      </form>


      {cargando && (
        <Cargando
          mensaje={
            demora
              ? "El servidor está despertando, puede tardar hasta un minuto..."
              : "Comprobando tus credenciales..."
          }
        />
      )}


      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

    </section>
  );
}