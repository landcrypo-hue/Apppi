import type { NextRequest } from "next/server"
import { handlePlans } from "@/lib/server/plans-api"

export const GET = (request: NextRequest) => handlePlans(request)
export const POST = (request: NextRequest) => handlePlans(request)
