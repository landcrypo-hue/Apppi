import type { NextRequest } from "next/server"
import { handleProcedures } from "@/lib/server/phase4"

// Next.js "[...path]" does not match the bare /api/procedures URL, so list/create live here.
export const GET = (request: NextRequest) => handleProcedures(request)
export const POST = (request: NextRequest) => handleProcedures(request)
