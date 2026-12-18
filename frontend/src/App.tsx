import { useEffect, useRef, useState } from "react";
//import "./App.css";

import Login from "./Components/Login";
import GeneralHeader from "./Components/GeneralHeader";
import ViajesClientes from "./Components/ViajesClientes";
import ViajesStaff from "./Components/ViajesStaff";
import PanelAdmin from "./Components/PanelAdmin";
import Bandeja from "./Components/Bandeja";
import GeneralFooter from "./Components/GeneralFooter";
import TipoUsuario from "./Components/TipoUsuario";
import Cargando from "./Components/Cargando";
import Perfil from "./Components/Perfil";
import VentanaMensajes from "./Components/VentanaMensajes";

import {
  EVENTO_SESION_EXPIRADA,
  cerrarSesion,
  obtenerRefreshGuardado,
  refreshAccessToken,
  obtenerMensajes,
  type Mensaje,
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
  const [pantalla, setPantalla] = useState<"inicio" | "perfil" | "mensajes">("inicio");
  const [noLeidos, setNoLeidos] = useState(0);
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
  // MENSAJES SIN LEER (se revisan al entrar y cada minuto)
  // ==========================================================

  const miId = perfil?.id;
  const hayTokenYSesion = accessToken !== "" && login !== "" && miId !== undefined;

  useEffect(() => {

    if (!hayTokenYSesion) {
      return;
    }

    let activo = true;

    async function revisar() {
      try {
        const lista = await obtenerMensajes(accessToken, setAccessToken, true);
        if (activo) {
          setNoLeidos(
            lista.filter((m) => m.destinatario === miId && !m.leido).length
          );
        }
      } catch {
        // Un fallo puntual no debe molestar al usuario.
      }
    }

    revisar();
    const intervalo = window.setInterval(revisar, 60_000);

    return () => {
      activo = false;
      window.clearInterval(intervalo);
    };

    // El token se renueva solo; no debe reiniciar el sondeo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hayTokenYSesion, miId]);


  // ==========================================================
  // VENTANA EMERGENTE CON LOS MENSAJES NUEVOS (una vez al iniciar sesión)
  // ==========================================================

  const [nuevos, setNuevos] = useState<Mensaje[]>([]);
  const popupMostrado = useRef(false);
  const avisosActivos = perfil?.avisos_emergentes ?? false;

  useEffect(() => {

    if (!hayTokenYSesion) {
      popupMostrado.current = false;
      return;
    }

    if (popupMostrado.current || !avisosActivos) {
      return;
    }

    popupMostrado.current = true;

    obtenerMensajes(accessToken, setAccessToken)
      .then((lista) =>
        setNuevos(
          lista
            .filter((m) => m.destinatario === miId && !m.leido)
            .sort((a, b) => a.creado_en.localeCompare(b.creado_en))
        )
      )
      .catch(() => {
        // Sin ventana: los mensajes siguen en la bandeja.
      });

    // Solo al iniciar sesión.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hayTokenYSesion, avisosActivos]);


  // ==========================================================
  // SESIÓN EXPIRADA EN CUALQUIER PARTE DE LA APLICACIÓN
  // ==========================================================

  useEffect(() => {

    function alExpirar() {
      setAccessToken("");
      setPerfil(null);
      setPantalla("inicio");
      setNoLeidos(0);
      setNuevos([]);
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
    setPantalla("inicio");
    setNoLeidos(0);
    setNuevos([]);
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
    setPantalla("perfil");
  }

  const contextoMoneda = {
    moneda: perfil?.moneda ?? "USD",
    abrirConfiguracion: () => abrirPerfil(true),
  };


  return (
    <MonedaContext.Provider value={contextoMoneda}>

      <GeneralHeader
        perfil={perfil}
        noLeidos={noLeidos}
        onPerfil={() => abrirPerfil()}
        onMensajes={() => setPantalla("mensajes")}
        onLogout={handleLogout}
      />

      {nuevos.length > 0 && (
        <VentanaMensajes
          accessToken={accessToken}
          onRefreshToken={setAccessToken}
          mensajes={nuevos}
          onCerrar={() => setNuevos([])}
          onLeido={() => setNoLeidos((n) => Math.max(0, n - 1))}
        />
      )}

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

        {perfil && login !== "" && pantalla === "perfil" && (
          <Perfil
            perfil={perfil}
            accessToken={accessToken}
            onRefreshToken={setAccessToken}
            onGuardado={setPerfil}
            onVolver={() => setPantalla("inicio")}
            enfocarMoneda={enfocarMoneda}
          />
        )}


        {perfil && login !== "" && pantalla === "mensajes" && (
          <Bandeja
            accessToken={accessToken}
            onRefreshToken={setAccessToken}
            miId={perfil.id}
            onVolver={() => setPantalla("inicio")}
            onNoLeidos={setNoLeidos}
          />
        )}


        {login === "cliente" && pantalla === "inicio" && (
          <ViajesClientes
            accessToken={accessToken}
            onRefreshToken={setAccessToken}
          />
        )}


        {/* ==================================================
            ADMIN
        ================================================== */}

        {login === "admin" && pantalla === "inicio" && perfil && (
          <PanelAdmin
            accessToken={accessToken}
            onRefreshToken={setAccessToken}
            miId={perfil.id}
          />
        )}


        {/* ==================================================
            STAFF
        ================================================== */}

        {login === "staff" && pantalla === "inicio" && perfil && (
          <ViajesStaff
            accessToken={accessToken}
            onRefreshToken={setAccessToken}
            miId={perfil.id}
          />
        )}

      </main>

      <GeneralFooter />

    </MonedaContext.Provider>
  );
}


export default App;