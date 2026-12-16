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
import Perfil from "./Components/Perfil";

import {
  EVENTO_SESION_EXPIRADA,
  cerrarSesion,
  obtenerRefreshGuardado,
  refreshAccessToken,
  type UsuarioActual,
} from "./Services/api";
import { MonedaContext } from "./Services/moneda";


function App() {

  // "restaurando": se comprueba si había una sesión guardada.
  const [login, setLogin] = useState(
    obtenerRefreshGuardado() ? "restaurando" : ""
  );
  const [accessToken, setAccessToken] = useState("");
  const [perfil, setPerfil] = useState<UsuarioActual | null>(null);
  const [verPerfil, setVerPerfil] = useState(false);
  const [enfocarMoneda, setEnfocarMoneda] = useState(false);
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
      setPerfil(null);
      setVerPerfil(false);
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
    setPerfil(null);
    setVerPerfil(false);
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

  function handleConnect(usuario: UsuarioActual) {

    setPerfil(usuario);

    setLogin(usuario.rol);
  }


  // ==========================================================
  // PERFIL Y MONEDA
  // ==========================================================

  function abrirPerfil(moneda = false) {
    setEnfocarMoneda(moneda);
    setVerPerfil(true);
  }

  const contextoMoneda = {
    moneda: perfil?.moneda ?? "USD",
    abrirConfiguracion: () => abrirPerfil(true),
  };


  return (
    <MonedaContext.Provider value={contextoMoneda}>

      <GeneralHeader
        perfil={perfil}
        onPerfil={() => abrirPerfil()}
        onLogout={handleLogout}
      />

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

        {perfil && login !== "" && verPerfil && (
          <Perfil
            perfil={perfil}
            accessToken={accessToken}
            onRefreshToken={setAccessToken}
            onGuardado={setPerfil}
            onVolver={() => setVerPerfil(false)}
            enfocarMoneda={enfocarMoneda}
          />
        )}


        {login === "cliente" && !verPerfil && (
          <ViajesClientes
            accessToken={accessToken}
            onRefreshToken={setAccessToken}
          />
        )}


        {/* ==================================================
            ADMIN
        ================================================== */}

        {login === "admin" && !verPerfil && (
          <ViajesAdmin />
        )}


        {/* ==================================================
            STAFF
        ================================================== */}

        {login === "staff" && !verPerfil && (
          <ViajesStaff />
        )}

      </main>

      <GeneralFooter />

    </MonedaContext.Provider>
  );
}


export default App;