import { useEffect, useState } from "react";

import {
  conectarTipoUsuario,
  type UsuarioActual,
} from "../Services/api";
import Cargando from "./Cargando";


interface TipoUsuarioProps {

  accessToken: string;

  onConnect: (usuario: UsuarioActual) => void;

  onRefreshToken: (
    accessToken: string
  ) => void;
}


export default function TipoUsuario({
  accessToken,
  onConnect,
  onRefreshToken,
}: TipoUsuarioProps) {

  const [error, setError] = useState("");


  useEffect(() => {

    async function conectar() {

      try {

        const usuario = await conectarTipoUsuario(
          accessToken,
          onRefreshToken
        );

        onConnect(usuario);

      } catch (error) {

        console.error(
          "Error obteniendo tipo de usuario:",
          error
        );

        setError(
          "No se pudo cargar tu cuenta. Recarga la página e inténtalo de nuevo."
        );

      }
    }


    if (accessToken) {
      conectar();
    }

  }, [
    accessToken,
    onConnect,
    onRefreshToken,
  ]);


  return (
    <section>

      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : (
        <Cargando mensaje="Cargando información del usuario..." />
      )}

    </section>
  );
}
