// En la copia de demostración se cambia con VITE_API_URL al compilar.
export const API_URL: string =
  import.meta.env.VITE_API_URL ?? "https://delivery-r9p0.onrender.com/api/";


// ============================================================
// TIPOS
// ============================================================

export interface Envio {
  id: number;
  viaje: number;
  producto: number;
  cliente: number;
  cliente_nombre?: string;
  // Roles que ya marcaron el check de este producto.
  marcas: string[];
  sku: string;
  qr_token: string;
  peso: string;
  tarifa: number | null;
  gastos_empresa: string;
  extra_fee: string;
  costo_compra: string;
  fee_tarjeta: string;
  fee_cuenta_premium: string;
  precio_fijo: string;
  aprobado: boolean;
  activo: boolean;
  rechazado: boolean;
  motivo_rechazo: string;
  qr_impreso: boolean;
  estado_entrega: string;
  estado_pago: string;
  subtotal: string;
  fee_total: string;
  monto_total: string;
  monto_total_lps: string;
  monto_pagado: string;
  creado_en: string;
  actualizado_en: string;
}

export interface Viaje {
  id: number;
  nombre: string;
  fecha: string;
  tipo_cambio_lps: string;
  creado_en: string;
  // Solo las ve el administrador.
  tarifa?: number | null;
  peso_total?: string;
  ingresos_totales?: string;
  gastos_totales?: string;
  fees_totales?: string;
  ganancia?: string;
  cantidad_envios?: number;
}

export interface GastoViaje {
  id: number;
  viaje: number;
  concepto: string;
  monto: string;
}

export interface Producto {
  id: number;
  nombre: string;
  cliente: number;
  descripcion: string;
  rubro: string;
  categoria: string;
  cantidad_items: number;
  creado_en: string;
}

export type Moneda = "USD" | "HNL";

export interface UsuarioActual {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  telefono: string;
  foto: string;
  moneda: Moneda;
  avisos_emergentes: boolean;
  iniciales: string;
  rol: string;
}

// Lo que el usuario puede cambiar de su perfil.
export type DatosPerfil = Partial<
  Pick<
    UsuarioActual,
    "first_name" | "last_name" | "email" | "telefono" | "foto" | "moneda" | "avisos_emergentes"
  >
>;

// Errores por campo que devuelve el servidor (400).
export class ErrorDeValidacion extends Error {
  campos: Record<string, string>;

  constructor(campos: Record<string, string>) {
    super("Datos no válidos");
    this.campos = campos;
  }
}


// Texto de error para mostrar al usuario: el mensaje del servidor si lo
// hay (400 por campo o "detail"), si no el texto por defecto.
export function mensajeDeError(e: unknown, defecto: string) {

  if (e instanceof ErrorDeValidacion) {
    return Object.values(e.campos)[0] ?? defecto;
  }

  if (e instanceof Error && e.message && !e.message.startsWith("Error ")) {
    return e.message;
  }

  return defecto;
}


// ============================================================
// SESIÓN
// ============================================================
//
// El frontend y el backend están en dominios distintos y los
// navegadores (sobre todo en iPhone) bloquean las cookies entre
// sitios. Por eso el refresh token se guarda en el navegador.
// El servidor lo rota en cada uso y lo revoca al cerrar sesión.

const CLAVE_REFRESH = "sendu_refresh";

export const EVENTO_SESION_EXPIRADA = "sendu-sesion-expirada";


export function obtenerRefreshGuardado(): string | null {
  try {
    return localStorage.getItem(CLAVE_REFRESH);
  } catch {
    return null;
  }
}


export function guardarRefresh(refresh: string) {
  try {
    localStorage.setItem(CLAVE_REFRESH, refresh);
  } catch {
    // Sin almacenamiento disponible: la sesión durará solo la visita.
  }
}


function borrarRefresh() {
  try {
    localStorage.removeItem(CLAVE_REFRESH);
  } catch {
    // Nada que borrar.
  }
}


// ============================================================
// REFRESH ACCESS TOKEN
// ============================================================

export async function refreshAccessToken(): Promise<string> {

  const refresh = obtenerRefreshGuardado();

  if (!refresh) {
    throw new Error("No hay sesión guardada");
  }

  const response = await fetch(`${API_URL}token/refresh/`, {
    method: "POST",

    headers: {
      "Content-Type": "application/json",
    },

    body: JSON.stringify({ refresh }),
  });

  if (!response.ok) {

    // Solo una respuesta 401 significa que la sesión terminó.
    // Un error del servidor no debe cerrar la sesión.
    if (response.status === 401) {
      borrarRefresh();
      window.dispatchEvent(new Event(EVENTO_SESION_EXPIRADA));
    }

    throw new Error("La sesión ha expirado");
  }

  const data = await response.json();

  // El servidor entrega un refresh nuevo en cada renovación.
  if (data.refresh) {
    guardarRefresh(data.refresh);
  }

  return data.access;
}


// ============================================================
// CERRAR SESIÓN
// ============================================================

export async function cerrarSesion(): Promise<void> {

  const refresh = obtenerRefreshGuardado();

  borrarRefresh();

  if (!refresh) {
    return;
  }

  try {
    await fetch(`${API_URL}token/logout/`, {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({ refresh }),
    });
  } catch (error) {
    // La sesión local ya se cerró; revocarla en el servidor
    // es un refuerzo que no debe bloquear al usuario.
    console.error(error);
  }
}


// ============================================================
// FETCH AUTENTICADO
// ============================================================

export async function fetchWithAuth(
  url: string,
  accessToken: string,
  onRefreshToken: (accessToken: string) => void,
  opciones: { method?: string; body?: string } = {}
): Promise<Response> {

  // ----------------------------------------------------------
  // PRIMER INTENTO
  // ----------------------------------------------------------

  let response = await fetch(url, {
    method: opciones.method ?? "GET",
    body: opciones.body,

    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },

    credentials: "include",
  });


  // ----------------------------------------------------------
  // ACCESS TOKEN TODAVÍA ES VÁLIDO
  // ----------------------------------------------------------

  if (response.status !== 401) {
    return response;
  }


  // ----------------------------------------------------------
  // ACCESS TOKEN EXPIRÓ
  // ----------------------------------------------------------

  console.log("Access token expirado. Intentando renovar...");

  const newAccessToken = await refreshAccessToken();


  // ----------------------------------------------------------
  // GUARDAR EL NUEVO TOKEN EN APP.TSX
  // ----------------------------------------------------------

  onRefreshToken(newAccessToken);


  // ----------------------------------------------------------
  // SEGUNDO INTENTO CON EL NUEVO TOKEN
  // ----------------------------------------------------------

  response = await fetch(url, {
    method: opciones.method ?? "GET",
    body: opciones.body,

    headers: {
      Authorization: `Bearer ${newAccessToken}`,
      "Content-Type": "application/json",
    },

    credentials: "include",
  });

  return response;
}


// ============================================================
// CONECTAR TIPO DE USUARIO
// ============================================================

export async function conectarTipoUsuario(
  accessToken: string,
  onRefreshToken: (accessToken: string) => void
): Promise<UsuarioActual> {

  const response = await fetchWithAuth(
    `${API_URL}usuario/`,
    accessToken,
    onRefreshToken
  );

  if (!response.ok) {
    throw new Error("No se pudo obtener el tipo de usuario");
  }

  return response.json();
}


// ============================================================
// GUARDAR PERFIL
// ============================================================

export async function guardarPerfil(
  accessToken: string,
  onRefreshToken: (accessToken: string) => void,
  datos: DatosPerfil
): Promise<UsuarioActual> {

  const response = await fetchWithAuth(
    `${API_URL}usuario/`,
    accessToken,
    onRefreshToken,
    { method: "PATCH", body: JSON.stringify(datos) }
  );

  if (response.status === 400) {

    const errores: Record<string, string[] | string> =
      await response.json();

    const campos: Record<string, string> = {};

    for (const [campo, mensaje] of Object.entries(errores)) {
      campos[campo] = Array.isArray(mensaje) ? mensaje[0] : mensaje;
    }

    throw new ErrorDeValidacion(campos);
  }

  if (!response.ok) {
    throw new Error("No se pudo guardar el perfil");
  }

  return response.json();
}


// ============================================================
// OBTENER ENVIOS
// ============================================================

export async function obtenerEnvios(
  accessToken: string,
  onRefreshToken: (accessToken: string) => void
): Promise<Envio[]> {

  const response = await fetchWithAuth(
    `${API_URL}envios/`,
    accessToken,
    onRefreshToken
  );

  if (!response.ok) {
    throw new Error("No se pudieron obtener los envíos");
  }

  return response.json();
}


// ============================================================
// OBTENER VIAJES
// ============================================================

export async function obtenerViajes(
  accessToken: string,
  onRefreshToken: (accessToken: string) => void
): Promise<Viaje[]> {

  const response = await fetchWithAuth(
    `${API_URL}viajes/`,
    accessToken,
    onRefreshToken
  );

  if (!response.ok) {
    throw new Error("No se pudieron obtener los viajes");
  }

  return response.json();
}


// ============================================================
// OBTENER PRODUCTOS
// ============================================================

export async function obtenerProductos(
  accessToken: string,
  onRefreshToken: (accessToken: string) => void
): Promise<Producto[]> {

  const response = await fetchWithAuth(
    `${API_URL}productos/`,
    accessToken,
    onRefreshToken
  );

  if (!response.ok) {
    throw new Error("No se pudieron obtener los productos");
  }

  return response.json();
}


// ============================================================
// PANEL DEL ADMINISTRADOR Y MENSAJES
// ============================================================

export interface Usuario {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  telefono: string;
  is_active: boolean;
  ultima_tarifa?: number | null;
  iniciales: string;
  rol: "admin" | "staff" | "cliente";
}

export interface AsignacionStaff {
  id: number;
  viaje: number;
  usuario: number;
  rol: string;
}

export interface Mensaje {
  id: number;
  remitente: number;
  remitente_nombre: string;
  destinatario: number;
  destinatario_nombre: string;
  texto: string;
  // Solo viene en los listados completos.
  imagen?: string;
  tiene_imagen: boolean;
  leido: boolean;
  creado_en: string;
}

export type OnRefresh = (accessToken: string) => void;


// Petición con sesión que devuelve el JSON (o null si no hay cuerpo).
// Un 400 llega como ErrorDeValidacion con el mensaje de cada campo.
async function pedir<T>(
  ruta: string,
  accessToken: string,
  onRefreshToken: OnRefresh,
  opciones: { method?: string; datos?: unknown } = {}
): Promise<T> {

  const response = await fetchWithAuth(
    `${API_URL}${ruta}`,
    accessToken,
    onRefreshToken,
    {
      method: opciones.method,
      body:
        opciones.datos === undefined
          ? undefined
          : JSON.stringify(opciones.datos),
    }
  );

  if (response.status === 400) {

    const errores: Record<string, string[] | string> =
      await response.json();

    const campos: Record<string, string> = {};

    for (const [campo, mensaje] of Object.entries(errores)) {
      campos[campo] = Array.isArray(mensaje) ? mensaje[0] : String(mensaje);
    }

    throw new ErrorDeValidacion(campos);
  }

  if (!response.ok) {

    // Los errores de negocio (409, 400 sueltos) traen un "detail".
    let detalle = "";

    try {
      detalle = (await response.json()).detail ?? "";
    } catch {
      // sin cuerpo JSON
    }

    throw new Error(detalle || `Error ${response.status} en ${ruta}`);
  }

  return response.status === 204 ? (null as T) : response.json();
}


export const obtenerUsuarios = (t: string, r: OnRefresh) =>
  pedir<Usuario[]>("usuarios/", t, r);

export const obtenerStaff = (t: string, r: OnRefresh) =>
  pedir<AsignacionStaff[]>("staff/", t, r);

export const asignarStaff = (
  t: string,
  r: OnRefresh,
  datos: { viaje: number; usuario: number; rol: string }
) => pedir<AsignacionStaff>("staff/", t, r, { method: "POST", datos });

export const quitarStaff = (t: string, r: OnRefresh, id: number) =>
  pedir<null>(`staff/${id}/`, t, r, { method: "DELETE" });

// Lo que el administrador puede fijar en un envío.
export type DatosEnvio = Partial<
  Pick<
    Envio,
    | "aprobado"
    | "activo"
    | "rechazado"
    | "motivo_rechazo"
    | "estado_entrega"
    | "peso"
    | "precio_fijo"
    | "tarifa"
    | "costo_compra"
    | "fee_tarjeta"
    | "fee_cuenta_premium"
    | "extra_fee"
  >
>;

export interface Tarifa {
  id: number;
  nombre: string;
  precio_por_libra: string;
  activa: boolean;
}

export type Rol = "cliente" | "staff" | "admin";

export interface DatosNuevoUsuario {
  username: string;
  password: string;
  rol: Rol;
  first_name: string;
  last_name: string;
  email: string;
  telefono: string;
}

export interface DatosNuevoProducto {
  nombre: string;
  rubro: string;
  cantidad_items: number;
  descripcion: string;
  // Solo el administrador los indica.
  cliente?: number;
  viaje?: number;
  tarifa?: number;
}

export const crearTarifa = (
  t: string,
  r: OnRefresh,
  datos: { nombre: string; precio_por_libra: string }
) => pedir<Tarifa>("tarifas/", t, r, { method: "POST", datos });

export const actualizarTarifa = (
  t: string,
  r: OnRefresh,
  id: number,
  datos: Partial<Pick<Tarifa, "nombre" | "precio_por_libra" | "activa">>
) => pedir<Tarifa>(`tarifas/${id}/`, t, r, { method: "PATCH", datos });

export const eliminarTarifa = (t: string, r: OnRefresh, id: number) =>
  pedir<null>(`tarifas/${id}/`, t, r, { method: "DELETE" });

export const obtenerTarifas = (t: string, r: OnRefresh) =>
  pedir<Tarifa[]>("tarifas/", t, r);

export interface DatosViaje {
  fecha: string;
  nombre: string;
  tipo_cambio_lps: string;
  tarifa?: number | null;
}

export const crearViaje = (t: string, r: OnRefresh, datos: DatosViaje) =>
  pedir<Viaje>("viajes/", t, r, { method: "POST", datos });

export const actualizarViaje = (
  t: string,
  r: OnRefresh,
  id: number,
  datos: Partial<DatosViaje>
) => pedir<Viaje>(`viajes/${id}/`, t, r, { method: "PATCH", datos });

export const eliminarViaje = (t: string, r: OnRefresh, id: number) =>
  pedir<null>(`viajes/${id}/`, t, r, { method: "DELETE" });

export const obtenerViaje = (t: string, r: OnRefresh, id: number) =>
  pedir<Viaje>(`viajes/${id}/`, t, r);

export const obtenerGastos = (t: string, r: OnRefresh) =>
  pedir<GastoViaje[]>("gastos/", t, r);

export const crearGasto = (
  t: string,
  r: OnRefresh,
  datos: { viaje: number; concepto: string; monto: string }
) => pedir<GastoViaje>("gastos/", t, r, { method: "POST", datos });

export const eliminarGasto = (t: string, r: OnRefresh, id: number) =>
  pedir<null>(`gastos/${id}/`, t, r, { method: "DELETE" });

export interface DatosEdicionUsuario {
  username?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  telefono?: string;
  rol?: Rol;
  is_active?: boolean;
  password?: string;
}

export const actualizarUsuario = (
  t: string,
  r: OnRefresh,
  id: number,
  datos: DatosEdicionUsuario
) => pedir<Usuario>(`usuarios/${id}/`, t, r, { method: "PATCH", datos });

export const eliminarUsuario = (t: string, r: OnRefresh, id: number) =>
  pedir<null>(`usuarios/${id}/`, t, r, { method: "DELETE" });

export const crearUsuario = (
  t: string,
  r: OnRefresh,
  datos: DatosNuevoUsuario
) => pedir<Usuario>("usuarios/", t, r, { method: "POST", datos });

export const solicitarProducto = (
  t: string,
  r: OnRefresh,
  datos: DatosNuevoProducto
) => pedir<Envio>("solicitar-producto/", t, r, { method: "POST", datos });

export const actualizarEnvio = (
  t: string,
  r: OnRefresh,
  id: number,
  datos: DatosEnvio
) => pedir<Envio>(`envios/${id}/`, t, r, { method: "PATCH", datos });

export const actualizarProducto = (
  t: string,
  r: OnRefresh,
  id: number,
  datos: Partial<Pick<Producto, "nombre" | "rubro" | "cantidad_items" | "descripcion">>
) => pedir<Producto>(`productos/${id}/`, t, r, { method: "PATCH", datos });

export const marcarEnvio = (
  t: string,
  r: OnRefresh,
  id: number,
  rol: string,
  marcado: boolean
) =>
  pedir<Envio>(`envios/${id}/marcar/`, t, r, {
    method: "POST",
    datos: { rol, marcado },
  });

export interface ResultadoEscaneo {
  envio: Envio;
  ya_marcado: boolean;
}

export const escanearCodigo = (
  t: string,
  r: OnRefresh,
  datos: { codigo: string; viaje: number; rol: string }
) =>
  pedir<ResultadoEscaneo>("envios/escanear/", t, r, {
    method: "POST",
    datos,
  });

export const eliminarEnvio = (t: string, r: OnRefresh, id: number) =>
  pedir<null>(`envios/${id}/`, t, r, { method: "DELETE" });

// resumen: listado ligero, sin las imágenes.
export const obtenerMensajes = (t: string, r: OnRefresh, resumen = false) =>
  pedir<Mensaje[]>(resumen ? "mensajes/?resumen=1" : "mensajes/", t, r);

export const borrarMensaje = (t: string, r: OnRefresh, id: number) =>
  pedir<null>(`mensajes/${id}/`, t, r, { method: "DELETE" });

export const enviarMensaje = (
  t: string,
  r: OnRefresh,
  datos: { destinatarios: number[]; texto: string; imagen?: string }
) =>
  pedir<{ enviados: number }>("mensajes/", t, r, { method: "POST", datos });

export const marcarMensajeLeido = (t: string, r: OnRefresh, id: number) =>
  pedir<Mensaje>(`mensajes/${id}/`, t, r, {
    method: "PATCH",
    datos: { leido: true },
  });


// ---- Conexiones y registro de cambios (solo administrador) ----

export interface Conexion {
  id: number;
  usuario: number;
  usuario_nombre: string;
  username: string;
  rol: string;
  inicio: string;
  ultimo_acceso: string;
  cerrada_en: string | null;
  en_linea: boolean;
}

export interface RegistroCambio {
  id: number;
  usuario: number | null;
  usuario_nombre: string;
  momento: string;
  accion: string;
  accion_texto: string;
  entidad: string;
  objeto: string;
  detalle: string;
}

export const obtenerConexiones = (
  t: string,
  r: OnRefresh,
  opciones: { enLinea?: boolean; limit?: number } = {}
) => {
  const q = new URLSearchParams();
  if (opciones.enLinea) q.set("en_linea", "1");
  if (opciones.limit) q.set("limit", String(opciones.limit));
  return pedir<Conexion[]>(`conexiones/?${q}`, t, r);
};

export const obtenerCambios = (
  t: string,
  r: OnRefresh,
  opciones: { usuario?: number; limit?: number } = {}
) => {
  const q = new URLSearchParams();
  if (opciones.usuario) q.set("usuario", String(opciones.usuario));
  if (opciones.limit) q.set("limit", String(opciones.limit));
  return pedir<RegistroCambio[]>(`cambios/?${q}`, t, r);
};

// Anota que ya se imprimió el QR de estos productos (solo administrador).
export const marcarImpresos = (t: string, r: OnRefresh, ids: number[]) =>
  pedir<Envio[]>("envios/marcar-impresos/", t, r, {
    method: "POST",
    datos: { ids },
  });
