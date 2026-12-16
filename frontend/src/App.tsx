import { useEffect, useState } from "react";
//import "./App.css";

import Login from "./Components/Login";
import GeneralHeader from "./Components/GeneralHeader";
import ViajesClientes from "./Components/ViajesClientes";
import ViajesStaff from "./Components/ViajesStaff";
import ViajesAdmin from "./Components/ViajesAdmin";
import GeneralFooter from "./Components/GeneralFooter";
import TipoUsuario from "./Components/TipoUsuario";
import Cargando from "./Components/Cargando";

import {
  EVENTO_SESION_EXPIRADA,
  cerrarSesion,
  obtenerRefreshGuardado,
  refreshAccessToken,
} from "./Services/api";


function App() {

  // "restaurando": se comprueba si había una sesión guardada.
  const [login, setLogin] = useState(
    obtenerRefreshGuardado() ? "restaurando" : ""
  );
  const [accessToken, setAccessToken] = useState("");
  const [aviso, setAviso] = useState("");


  // ==========================================================
  // RESTAURAR LA SESIÓN AL ABRIR O RECARGAR LA PÁGINA
  // ==========================================================

  useEffect(() => {

    if (login !== "restaurando") {
      return;
    }

    refreshAccessToken()
      .then((nuevoAccessToken) => {
        setAccessToken(nuevoAccessToken);
        setLogin("cargando");
      })
      .catch(() => {
        // Si el servidor falló (no caducó la sesión), la sesión
        // guardada se conserva y basta con volver a intentarlo.
        setLogin("");
      });

  }, [login]);


  // ==========================================================
  // SESIÓN EXPIRADA EN CUALQUIER PARTE DE LA APLICACIÓN
  // ==========================================================

  useEffect(() => {

    function alExpirar() {
      setAccessToken("");
      setLogin("");
      setAviso("Tu sesión expiró. Inicia sesión de nuevo.");
    }

    window.addEventListener(EVENTO_SESION_EXPIRADA, alExpirar);

    return () =>
      window.removeEventListener(EVENTO_SESION_EXPIRADA, alExpirar);

  }, []);


  // ==========================================================
  // CERRAR SESIÓN
  // ==========================================================

  async function handleLogout() {

    await cerrarSesion();

    setAccessToken("");
    setAviso("");
    setLogin("");
  }


  // ==========================================================
  // LOGIN
  // ==========================================================

  function handleLogin(accessToken: string) {

    setAccessToken(accessToken);

    setAviso("");

    setLogin("cargando");
  }


  // ==========================================================
  // TIPO DE USUARIO
  // ==========================================================

  function handleConnect(rol: string) {

    setLogin(rol);
  }


  return (
    <>

      <GeneralHeader />

      <main>

        {/* ==================================================
            LOGIN
        ================================================== */}

        {login === "restaurando" && (
          <Cargando mensaje="Recuperando tu sesión..." />
        )}


        {login === "" && (
          <>
            {aviso && (
              <p className="error" role="alert">
                {aviso}
              </p>
            )}

            <Login onLogin={handleLogin} />
          </>
        )}


        {/* ==================================================
            CONECTANDO USUARIO
        ================================================== */}

        {login === "cargando" && (
          <TipoUsuario
            accessToken={accessToken}
            onConnect={handleConnect}
            onRefreshToken={setAccessToken}
          />
        )}


        {/* ==================================================
            CLIENTE
        ================================================== */}

        {login === "cliente" && (
          <ViajesClientes
            accessToken={accessToken}
            onRefreshToken={setAccessToken}
          />
        )}


        {/* ==================================================
            ADMIN
        ================================================== */}

        {login === "admin" && (
          <ViajesAdmin />
        )}


        {/* ==================================================
            STAFF
        ================================================== */}

        {login === "staff" && (
          <ViajesStaff />
        )}

        {login !== "" && login !== "restaurando" && (
          <p className="cerrar-sesion">
            <button type="button" onClick={handleLogout}>
              Cerrar sesión
            </button>
          </p>
        )}

      </main>

      <GeneralFooter />

    </>
  );
}


export default App;