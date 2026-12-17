import { ETAPAS } from "../Services/etapas";


// ============================================================
// PROGRESO (los puntos)
// ============================================================

export default function Progreso({ etapa }: { etapa: number }) {

  return (
    <span
      className="progreso"
      role="img"
      aria-label={`Etapa ${etapa + 1} de ${ETAPAS.length}`}
    >
      {ETAPAS.map((_, indice) => (
        <span
          key={indice}
          className={indice <= etapa ? "punto lleno" : "punto"}
        />
      ))}
    </span>
  );
}
