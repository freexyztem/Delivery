import { useEffect, useRef, useState } from "react";

import type { UsuarioActual } from "../Services/api";


interface GeneralHeaderProps {
  // Sin perfil no hay sesión iniciada: solo se muestra la marca.
  perfil: UsuarioActual | null;
  noLeidos?: number;
  onPerfil?: () => void;
  onMensajes?: () => void;
  onLogout?: () => void;
}


export default function GeneralHeader({
  perfil,
  noLeidos = 0,
  onPerfil,
  onMensajes,
  onLogout,
}: GeneralHeaderProps) {

  const [menuAbierto, setMenuAbierto] = useState(false);
  const contenedor = useRef<HTMLDivElement>(null);


  // Cerrar el menú al tocar fuera o con Escape.
  useEffect(() => {

    if (!menuAbierto) {
      return;
    }

    function alTocar(evento: MouseEvent) {
      if (!contenedor.current?.contains(evento.target as Node)) {
        setMenuAbierto(false);
      }
    }

    function alTeclear(evento: KeyboardEvent) {
      if (evento.key === "Escape") {
        setMenuAbierto(false);
      }
    }

    document.addEventListener("mousedown", alTocar);
    document.addEventListener("keydown", alTeclear);

    return () => {
      document.removeEventListener("mousedown", alTocar);
      document.removeEventListener("keydown", alTeclear);
    };

  }, [menuAbierto]);


  return (
    <header className="encabezado">

      <span className="encabezado-marca">SENDU</span>

      {perfil && (
        <>
          {/* Espacios del diseño, todavía sin función. */}
          <span className="encabezado-circulo" aria-hidden="true" />
          <span className="encabezado-circulo" aria-hidden="true" />

          <div className="avatar-contenedor" ref={contenedor}>

            <button
              type="button"
              className="avatar"
              aria-haspopup="menu"
              aria-expanded={menuAbierto}
              aria-label="Menú de la cuenta"
              onClick={() => setMenuAbierto(!menuAbierto)}
            >
              {perfil.foto
                ? <img src={perfil.foto} alt="" />
                : perfil.iniciales}
              {noLeidos > 0 && <span className="punto-aviso" aria-hidden="true" />}
            </button>

            {menuAbierto && (
              <div className="avatar-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuAbierto(false);
                    onPerfil?.();
                  }}
                >
                  Mi perfil
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuAbierto(false);
                    onMensajes?.();
                  }}
                >
                  Mensajes{noLeidos > 0 ? ` (${noLeidos})` : ""}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={onLogout}
                >
                  Cerrar sesión
                </button>
              </div>
            )}

          </div>
        </>
      )}

    </header>
  );
}
