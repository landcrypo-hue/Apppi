import type { NextRequest } from "next/server"
import { handleProcedures } from "@/lib/server/phase4"

export const GET = (request: NextRequest) => handleProcedures(request)
export const POST = (request: NextRequest) => handleProcedures(request)
export const PATCH = (request: NextRequest) => handleProcedures(request)
export const DELETE = (request: NextRequest) => handleProcedures(request)
