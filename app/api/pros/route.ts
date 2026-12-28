import type { NextRequest } from "next/server"
import { handlePros } from "@/lib/server/pros"

export const GET = (request: NextRequest) => handlePros(request)
