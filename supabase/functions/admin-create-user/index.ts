import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = new Set([
  "https://handresh.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5174",
]);

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : "https://handresh.github.io";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function jsonResponse(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: getCorsHeaders(req) });
  }
  if (req.method !== "POST") {
    return jsonResponse(req, { error: "Método no permitido." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse(req, { error: "Configuración del servidor incompleta." }, 500);
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return jsonResponse(req, { error: "Falta autenticación." }, 401);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const {
    data: { user: caller },
    error: callerError,
  } = await adminClient.auth.getUser(token);

  if (callerError || !caller) {
    return jsonResponse(req, { error: "Sesión inválida o expirada." }, 401);
  }

  const { data: callerProfile, error: profileError } = await adminClient
    .from("profiles")
    .select("role, active")
    .eq("id", caller.id)
    .single();

  if (profileError || !callerProfile || callerProfile.role !== "admin" || !callerProfile.active) {
    return jsonResponse(req, { error: "Solo un Administrador activo puede crear usuarios." }, 403);
  }

  try {
    const body = await req.json();
    const fullName = String(body?.fullName ?? "").trim();
    const email = String(body?.email ?? "").trim().toLowerCase();
    const password = String(body?.password ?? "");
    const role = body?.role === "admin" ? "admin" : "employee";
    const jobTitle =
      String(body?.jobTitle ?? "").trim() || (role === "admin" ? "Administrador" : "Técnico");

    if (!fullName) {
      return jsonResponse(req, { error: "El nombre completo es obligatorio." }, 400);
    }
    if (!email || !email.includes("@")) {
      return jsonResponse(req, { error: "Ingresa un correo electrónico válido." }, 400);
    }
    if (password.length < 6) {
      return jsonResponse(
        req,
        { error: "La contraseña inicial debe tener al menos 6 caracteres." },
        400,
      );
    }

    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { role, active: true },
      user_metadata: { full_name: fullName, job_title: jobTitle },
    });

    if (createError || !created.user) {
      const msg = createError?.message ?? "No se pudo crear la cuenta.";
      if (/already been registered|already exists/i.test(msg)) {
        return jsonResponse(
          req,
          { error: "Ya existe una cuenta registrada con ese correo electrónico." },
          409,
        );
      }
      return jsonResponse(req, { error: msg }, 400);
    }

    const { data: upserted, error: upsertError } = await adminClient
      .from("profiles")
      .upsert({
        id: created.user.id,
        full_name: fullName,
        email,
        role,
        job_title: jobTitle,
        active: true,
      })
      .select("*")
      .single();

    if (upsertError || !upserted) {
      try {
        await adminClient.auth.admin.deleteUser(created.user.id);
      } catch {
        // Best-effort rollback si falla la limpieza del usuario huérfano en Auth
      }
      return jsonResponse(
        req,
        { error: upsertError?.message ?? "No se pudo guardar el perfil del usuario." },
        500,
      );
    }

    return jsonResponse(req, {
      ok: true,
      profile: {
        id: String(upserted.id),
        fullName: String(upserted.full_name ?? fullName),
        email: String(upserted.email ?? email),
        role: upserted.role === "admin" ? "admin" : "employee",
        jobTitle: String(upserted.job_title ?? jobTitle),
        active: Boolean(upserted.active ?? true),
        createdAt: String(upserted.created_at ?? new Date().toISOString()),
      },
    });
  } catch (err) {
    return jsonResponse(
      req,
      { error: err instanceof Error ? err.message : "Error interno al crear usuario." },
      500,
    );
  }
});
