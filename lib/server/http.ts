import { NextResponse } from "next/server"
import { ConfigError, HttpError } from "@/lib/server/errors"

const NO_STORE = { "Cache-Control": "no-store" }

export function jsonOk(data: Record<string, unknown>, status = 200) {
  return NextResponse.json({ success: true, ...data }, { status, headers: NO_STORE })
}

export function errorResponse(error: unknown) {
  if (error instanceof HttpError) {
    return NextResponse.json({ success: false, error: error.message }, { status: error.status, headers: NO_STORE })
  }
  if (error instanceof ConfigError) {
    console.error("[config]", error.message)
    return NextResponse.json(
      { success: false, error: "Server is not configured yet. Please try again later." },
      { status: 500, headers: NO_STORE },
    )
  }
  console.error("[server]", error)
  return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500, headers: NO_STORE })
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const value = await request.json()
    return value && typeof value === "object" ? (value as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}
