import type { NextRequest } from "next/server"
import { handleReferrals } from "@/lib/server/referrals"

export const GET = (request: NextRequest) => handleReferrals(request)
