// Categorías de producto (máximo 10). Los valores coinciden con
// Producto.Rubro del backend; el icono sale de IconoCategoria.

export const CATEGORIAS = [
  { valor: "CALZADO", texto: "Calzado" },
  { valor: "ROPA", texto: "Ropa" },
  { valor: "ELECTRONICO", texto: "Electrónico" },
  { valor: "ACCESORIOS", texto: "Accesorios" },
  { valor: "BELLEZA", texto: "Belleza" },
  { valor: "JUGUETES", texto: "Juguetes" },
  { valor: "HOGAR", texto: "Hogar" },
  { valor: "LIBROS", texto: "Libros" },
  { valor: "DEPORTES", texto: "Deportes" },
  { valor: "OTROS", texto: "Otros" },
];


export function textoDeCategoria(valor: string) {
  return CATEGORIAS.find((c) => c.valor === valor)?.texto ?? "Otros";
}
