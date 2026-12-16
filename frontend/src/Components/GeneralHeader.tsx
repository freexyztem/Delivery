import { useEffect, useRef, useState } from "react";


interface GeneralHeaderProps {
  // Sin iniciales no hay sesión iniciada: solo se muestra la marca.
  iniciales?: string;
  onLogout?: () => void;
}


export default function GeneralHeader({
  iniciales,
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

      {iniciales && (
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
              {iniciales}
            </button>

            {menuAbierto && (
              <div className="avatar-menu" role="menu">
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
