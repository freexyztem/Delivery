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
  sku: string;
  qr_token: string;
  peso: string;
  tarifa: number;
  gastos_empresa: string;
  extra_fee: string;
  costo_compra: string;
  fee_tarjeta: string;
  fee_cuenta_premium: string;
  precio_fijo: string;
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
}

export interface Producto {
  id: number;
  nombre: string;
  cliente: number;
  descripcion: string;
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
  iniciales: string;
  rol: string;
}

// Lo que el usuario puede cambiar de su perfil.
export type DatosPerfil = Partial<
  Pick<
    UsuarioActual,
    "first_name" | "last_name" | "email" | "telefono" | "foto" | "moneda"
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