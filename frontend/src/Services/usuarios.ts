import type { Usuario } from "./api";


// Nombre completo, o el usuario si aún no lo ha puesto.
export function nombreDe(usuario: Pick<Usuario, "first_name" | "last_name" | "username">) {

  const completo = `${usuario.first_name} ${usuario.last_name}`.trim();

  return completo || usuario.username;
}


export const ROLES_STAFF = [
  { valor: "EMPACADOR", texto: "Empacador" },
  { valor: "VIAJERO", texto: "Viajero" },
  { valor: "DISTRIBUIDOR", texto: "Distribuidor" },
  { valor: "REPARTIDOR", texto: "Repartidor" },
];


export function fechaCorta(iso: string) {

  return new Date(iso).toLocaleString("es-HN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}
