// usuarios.js — Gestión de sesión, perfil y roles con Supabase
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

export const SUPABASE_URL = "https://mkbroohcxafknpzipltr.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_EDAtQEQNn7onM6E_066lXA_Uqeh3wnb";
export const DOMINIO_ALIAS = "puertomar.local";
export const BUCKET_FOTOS = "fotos-embarques";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export function normalizarEmailLogin(identificador = "") {
  const limpio = String(identificador).trim().toLowerCase();
  if (!limpio) return "";
  return limpio.includes("@") ? limpio : `${limpio}@${DOMINIO_ALIAS}`;
}

export function formatearFechaEcuador(fecha = new Date()) {
  const partes = new Intl.DateTimeFormat("es-EC", {
    timeZone: "America/Guayaquil",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(fecha);

  const dia = partes.find((p) => p.type === "day")?.value ?? "01";
  const mes = partes.find((p) => p.type === "month")?.value ?? "01";
  const anio = partes.find((p) => p.type === "year")?.value ?? "2026";
  return `${dia}/${mes}/${anio}`;
}

export async function obtenerPerfilActual() {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData?.user) {
    return { user: null, perfil: null, error: authError || null };
  }

  const user = authData.user;
  const { data: perfil, error: perfilError } = await supabase
    .from("perfiles")
    .select("id, usuario, email, nombre, rol, activo")
    .eq("id", user.id)
    .maybeSingle();

  if (perfilError || !perfil) {
    return {
      user,
      perfil: null,
      error: perfilError || new Error("PERFIL_NO_CONFIGURADO"),
    };
  }

  if (!perfil.activo) {
    await supabase.auth.signOut();
    return {
      user: null,
      perfil: null,
      error: new Error("USUARIO_INACTIVO"),
    };
  }

  const usuarioSap = String(
    perfil.usuario || (user.email || "").split("@")[0] || ""
  ).trim().toUpperCase();

  const nombreCompleto = String(perfil.nombre || usuarioSap)
    .trim()
    .toUpperCase();

  return {
    user,
    perfil: {
      id: perfil.id,
      usuario: usuarioSap,
      email: String(perfil.email || user.email || "").toLowerCase(),
      nombre: nombreCompleto, // Siempre el nombre completo en mayúsculas para mostrar en pantalla
      rol: String(perfil.rol || "").toLowerCase(),
      activo: Boolean(perfil.activo),
    },
    error: null,
  };
}

export async function iniciarSesionUsuario(identificador, password) {
  const email = normalizarEmailLogin(identificador);
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    throw error;
  }

  const estado = await obtenerPerfilActual();
  if (!estado.perfil) {
    throw estado.error || new Error("NO_SE_PUDO_VALIDAR_PERFIL");
  }

  return {
    session: data.session,
    user: estado.user,
    perfil: estado.perfil,
  };
}

export async function cerrarSesionUsuario(redirigirA = "login.html") {
  await supabase.auth.signOut();
  if (redirigirA) {
    window.location.replace(redirigirA);
  }
}

export async function requerirSesionYRol({
  rolesPermitidos = [],
  loginUrl = "login.html",
  fallbackUrl = "dashboard.html",
} = {}) {
  const { data: sessionData } = await supabase.auth.getSession();

  if (!sessionData?.session) {
    window.location.replace(loginUrl);
    return null;
  }

  const { perfil, error } = await obtenerPerfilActual();
  if (!perfil) {
    console.warn("Sesión inválida o perfil inactivo:", error?.message || error);
    window.location.replace(loginUrl);
    return null;
  }

  if (
    Array.isArray(rolesPermitidos) &&
    rolesPermitidos.length > 0 &&
    !rolesPermitidos.includes(perfil.rol)
  ) {
    window.location.replace(fallbackUrl);
    return null;
  }

  return perfil;
}

export function suscribirCambiosAuth(callback) {
  return supabase.auth.onAuthStateChange((_event, session) => {
    callback(session);
  });
}