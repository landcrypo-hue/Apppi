export const PI_NETWORK_CONFIG = {
  SDK_URL: "https://sdk.minepi.com/pi-sdk.js",
  SANDBOX: false,
} as const

export const BACKEND_CONFIG = {
  // Same origin: the app's own API (Cloudflare Worker). No third-party backend.
  BASE_URL: "",
  BLOCKCHAIN_BASE_URL: "https://api.mainnet.minepi.com",
} as const

export const BACKEND_URLS = {
  LOGIN: "/api/auth/login",
  ME: "/api/auth/me",
  INCOMPLETE_PAYMENT: "/api/pi/incomplete",
  APPROVE_PAYMENT: (_paymentId: string) => "/api/pi/approve-payment",
  COMPLETE_PAYMENT: (_paymentId: string) => "/api/pi/complete-payment",
} as const

export const PI_PLATFORM_URLS = {} as const

export const PI_BLOCKCHAIN_URLS = {
  GET_TRANSACTION: (txid: string) =>
    `${BACKEND_CONFIG.BLOCKCHAIN_BASE_URL}/transactions/${txid}/effects`,
} as const
