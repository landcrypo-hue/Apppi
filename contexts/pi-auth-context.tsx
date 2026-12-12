"use client";
import React, {  createContext,  useContext,  useState,  useEffect,  type ReactNode,} from "react";import { PI_NETWORK_CONFIG, BACKEND_URLS } from "@/lib/system-config";import { api, setApiAuthToken } from "@/lib/api";
export type LoginDTO = {  id: string;  username: string;  credits_balance: number;  terms_accepted: boolean;};
interface PiAuthResult {  accessToken: string;  user: {    uid: string;    username: string;  };}
declare global {  interface Window {    Pi: {      init: (config: { version: string; sandbox?: boolean }) => Promise<void>;      authenticate: (        scopes: string[],        paymentCallback?: (payment: any) => Promise<void>      ) => Promise<PiAuthResult>;    };  }}
const COMMUNICATION_REQUEST_TYPE = "@pi:app:sdk:communication_information_request";const DEFAULT_ERROR_MESSAGE =  "Failed to authenticate or login. Please refresh and try again.";
function isInIframe(): boolean {  try {    return window.self !== window.top;  } catch (error) {    if (      error instanceof DOMException &&      (error.name === "SecurityError" ||        error.code === DOMException.SECURITY_ERR ||        error.code === 18)    ) {      return true;    }    if (error instanceof Error && /Permission denied/i.test(error.message)) {      return true;    }    throw error;  }}
function parseJsonSafely(value: any): any {  if (typeof value === "string") {    try {      return JSON.parse(value);    } catch {      return null;    }  }  return typeof value === "object" && value !== null ? value : null;}
interface PiAuthContextType {  isAuthenticated: boolean;  authMessage: string;  hasError: boolean;  piAccessToken: string | null;  userData: LoginDTO | null;  error: string | null;  reinitialize: () => Promise<void>;  login: () => Promise<void>;  logout: () => void;}
const PiAuthContext = createContext<PiAuthContextType | undefined>(undefined);
const loadPiSDK = (): Promise<void> => {  return new Promise((resolve, reject) => {    const existingScript = document.querySelector(      `script[src="${PI_NETWORK_CONFIG.SDK_URL}"]`    );    if (existingScript) {      resolve();      return;    }
    const script = document.createElement("script");    if (!PI_NETWORK_CONFIG.SDK_URL) {      reject(new Error("SDK URL is not set"));      return;    }    script.src = PI_NETWORK_CONFIG.SDK_URL;    script.async = true;
    script.onload = () => resolve();    script.onerror = () => reject(new Error("Failed to load Pi SDK script"));
    document.head.appendChild(script);  });};
function requestParentCredentials(): Promise<{  accessToken: string;  appId: string | null;} | null> {  if (!isInIframe()) {    return Promise.resolve(null);  }
  const requestId = `${Date.now()}-${Math.random().toString(16).slice(2)}`;  const timeoutMs = 1500;
  return new Promise((resolve) => {    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const cleanup = (listener: (event: MessageEvent) => void) => {      window.removeEventListener("message", listener);      if (timeoutId !== null) {        clearTimeout(timeoutId);      }    };
    const messageListener = (event: MessageEvent) => {      if (event.source !== window.parent) return;
      const data = parseJsonSafely(event.data);      if (!data || data.type !== COMMUNICATION_REQUEST_TYPE || data.id !== requestId) {        return;      }
      cleanup(messageListener);
      const payload =        typeof data.payload === "object" && data.payload !== null          ? data.payload          : {};      const accessToken =        typeof payload.accessToken === "string" ? payload.accessToken : null;      const appId = typeof payload.appId === "string" ? payload.appId : null;
      resolve(accessToken ? { accessToken, appId } : null);    };
    timeoutId = setTimeout(() => {      cleanup(messageListener);      resolve(null);    }, timeoutMs);
    window.addEventListener("message", messageListener);
    window.parent.postMessage(      JSON.stringify({        type: COMMUNICATION_REQUEST_TYPE,        id: requestId,      }),      "*"    );  });}
const saveAuthSession = (rawData: string) => {  try {    localStorage.setItem("eservices_pi_user_data", rawData);    localStorage.setItem("pi_user", rawData);  } catch {}  try {    sessionStorage.setItem("eservices_pi_user_data", rawData);  } catch {}  try {    window.name = "ESERVICES_AUTH:" + encodeURIComponent(rawData);  } catch {}};
const clearAuthSession = () => {  try {    localStorage.removeItem("eservices_pi_user_data");    localStorage.removeItem("pi_user");  } catch {}  try {    sessionStorage.removeItem("eservices_pi_user_data");  } catch {}  try {    window.name = "";  } catch {}};
const loadAuthSession = (): LoginDTO | null => {  try {    const ls =      localStorage.getItem("eservices_pi_user_data") ||      localStorage.getItem("pi_user");    if (ls) return JSON.parse(ls);  } catch {}  try {    const ss = sessionStorage.getItem("eservices_pi_user_data");    if (ss) return JSON.parse(ss);  } catch {}  try {    if (window.name && window.name.startsWith("ESERVICES_AUTH:")) {      return JSON.parse(        decodeURIComponent(window.name.slice("ESERVICES_AUTH:".length))      );    }  } catch {}  return null;};
export function PiAuthProvider({ children }: { children: ReactNode }) {  const [isAuthenticated, setIsAuthenticated] = useState(false);  const [authMessage, setAuthMessage] = useState("");  const [hasError, setHasError] = useState(false);  const [piAccessToken, setPiAccessToken] = useState<string | null>(null);  const [userData, setUserData] = useState<LoginDTO | null>(null);  const [error, setError] = useState<string | null>(null);
  const authenticateAndLogin = async (    accessToken: string,    appId: string | null,    sdkUser?: { uid: string; username: string }  ): Promise<void> => {    setAuthMessage("Logging in...");
    if (accessToken) {      setPiAccessToken(accessToken);      setApiAuthToken(accessToken);    }
    try {      let endpoint: string;      let payload: { pi_auth_token: string; app_id?: string };      if (appId) {        endpoint = BACKEND_URLS.LOGIN_PREVIEW;        payload = { pi_auth_token: accessToken, app_id: appId };      } else {        endpoint = BACKEND_URLS.LOGIN;        payload = { pi_auth_token: accessToken };      }
      const loginRes = await api.post<LoginDTO>(endpoint, payload);      setUserData(loginRes.data);      saveAuthSession(JSON.stringify(loginRes.data));    } catch (backendErr) {      console.warn(" Backend login unavailable, using Pi SDK session:", backendErr);      if (sdkUser) {        const fallbackUser: LoginDTO = {          id: sdkUser.uid,          username: sdkUser.username,          credits_balance: 0,          terms_accepted: true,        };        setUserData(fallbackUser);        saveAuthSession(JSON.stringify(fallbackUser));      } else {        throw backendErr;      }    }  };
  const getErrorMessage = (err: unknown): string => {    if (!(err instanceof Error)) {      return "An unexpected error occurred. Please try again.";    }    const msg = err.message;    if (msg.includes("SDK failed to load")) {      return "Failed to load Pi Network SDK. Please check your internet connection.";    }    if (msg.includes("authenticate")) {      return "Pi Network authentication failed. Please try again.";    }    return `Authentication error: ${msg}`;  };
  const authenticateViaPiSdk = async (): Promise<void> => {    setAuthMessage("Initializing Pi Network...");    await window.Pi.init({      version: "2.0",      sandbox: PI_NETWORK_CONFIG.SANDBOX,    });
    setAuthMessage("Authenticating with Pi Network...");    const piAuthResult = await window.Pi.authenticate(
  ["username", "payments", "wallet_address"],
  async (payment) => {
    console.log("Paiement incomplet trouvé :", payment);
  }
);
    if (!piAuthResult.accessToken) {      throw new Error(DEFAULT_ERROR_MESSAGE);    }
    await authenticateAndLogin(      piAuthResult.accessToken,      null,      piAuthResult.user    );  };
  const initializePiAndAuthenticate = async () => {    setError(null);    setHasError(false);    try {      const parentCredentials = await requestParentCredentials();
      if (parentCredentials) {        await authenticateAndLogin(          parentCredentials.accessToken,          parentCredentials.appId        );      } else {        setAuthMessage("Loading Pi Network SDK...");        if (typeof window.Pi === "undefined") {          await loadPiSDK();        }        if (typeof window.Pi === "undefined") {          throw new Error(            "SDK failed to load: Pi object not available after script load"          );        }        await authenticateViaPiSdk();      }
      setIsAuthenticated(true);      setHasError(false);      setAuthMessage("");    } catch (err) {      console.error(" Pi Network initialization failed:", err);      setHasError(true);      const errorMessage = getErrorMessage(err);      setAuthMessage(errorMessage);      setError(errorMessage);    }  };
  const logout = () => {    clearAuthSession();    setIsAuthenticated(false);    setUserData(null);    setPiAccessToken(null);    setError(null);    setHasError(false);    setAuthMessage("");  };
  useEffect(() => {    try {      const parsed = loadAuthSession();      if (parsed) {        setUserData(parsed);        setIsAuthenticated(true);        setAuthMessage("");        setHasError(false);      }    } catch {}  }, []);
  const value: PiAuthContextType = {    isAuthenticated,    authMessage,    hasError,    piAccessToken,    userData,    error,    reinitialize: initializePiAndAuthenticate,    login: initializePiAndAuthenticate,    logout,  };
  return (    <PiAuthContext.Provider value={value}>{children}</PiAuthContext.Provider>  );}
export function usePiAuth() {  const context = useContext(PiAuthContext);  if (context === undefined) {    throw new Error("usePiAuth must be used within a PiAuthProvider");  }  return context;}

