import { SERVICE_PRICES } from "@/lib/server/catalog"
import { HttpError } from "@/lib/server/errors"
import { dispatch, route, type Route } from "@/lib/server/phase4"
import { FREE_PROCEDURES, FREE_STORAGE_BYTES, type PlanKey } from "@/lib/server/plans-config"
import { PLAN_KEYS, activeProcedures, applyPlanPayment, minTierFor, offersFor, planState, storageQuota } from "@/lib/server/plans"

const routes: Route[] = [
  route("GET", "/", 200, async (c) => {
    const uid = c.user.uid
    const n = async (sql: string) => (await c.db.prepare(sql).bind(uid).first<{ n: number }>())?.n ?? 0
    const props = await n("SELECT COUNT(*) AS n FROM rental_properties WHERE owner_uid = ?")
    const proc = await activeProcedures(c.db, uid)
    const q = await storageQuota(c.db, uid)
    const price = (id: string) => SERVICE_PRICES[id]
    const out: Record<string, unknown> = {}
    for (const plan of PLAN_KEYS) {
      const st = await planState(c.db, uid, plan)
      const usage = plan === "rentals" ? props : plan === "procedures" ? proc : q.used
      out[plan] = { ...st, usage, offers: offersFor(plan, price, await minTierFor(c, plan)) }
    }
    return { plans: out, free: { procedures: FREE_PROCEDURES, storageBytes: FREE_STORAGE_BYTES }, storage: q }
  }),
  route("POST", "/", 201, async (c) => {
    const plan = typeof c.body.plan === "string" ? (c.body.plan as PlanKey) : ("" as PlanKey)
    if (!PLAN_KEYS.includes(plan)) throw new HttpError(400, "Invalid plan")
    const pid = typeof c.body.pi_payment_id === "string" ? c.body.pi_payment_id : ""
    return { plan: await applyPlanPayment(c, plan, pid, await minTierFor(c, plan)) }
  }),
]

export const handlePlans = (request: Request) => dispatch(request, /^\/api\/plans/, routes)
