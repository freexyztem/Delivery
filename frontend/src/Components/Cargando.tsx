interface CargandoProps {
  mensaje: string;
}

export default function Cargando({ mensaje }: CargandoProps) {
  return (
    <p className="cargando" role="status">
      <span className="spinner" aria-hidden="true" />
      {mensaje}
    </p>
  );
}
