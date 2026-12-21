import type { PasskeyInfo } from "@/types"

const TOKEN_KEY = "monitor_token"
const API = process.env.NEXT_PUBLIC_API_URL ?? ""

type JsonCredentialDescriptor = Omit<PublicKeyCredentialDescriptor, "id"> & { id: string }
type CreationOptionsJSON = {
  publicKey: Omit<PublicKeyCredentialCreationOptions, "challenge" | "user" | "excludeCredentials"> & {
    challenge: string
    user: Omit<PublicKeyCredentialUserEntity, "id"> & { id: string }
    excludeCredentials?: JsonCredentialDescriptor[]
  }
}
type RequestOptionsJSON = {
  publicKey: Omit<PublicKeyCredentialRequestOptions, "challenge" | "allowCredentials"> & {
    challenge: string
    allowCredentials?: JsonCredentialDescriptor[]
  }
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token)
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY)
}

export function isTokenExpired(token: string): boolean {
  try {
    const [, payload] = token.split(".")
    const decoded = JSON.parse(atob(payload))
    // exp is in seconds
    return decoded.exp * 1000 < Date.now()
  } catch {
    return true
  }
}

export class PasscodeError extends Error {}

export function authMessage(error: unknown, fallback: string) {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "AbortError") {
      return "Passkey request cancelled or timed out. Try again."
    }
    if (error.name === "TimeoutError") return "The server took too long to respond. Try again."
    if (error.name === "InvalidStateError") return "This passkey is already registered."
  }
  if (error instanceof TypeError) return "Could not reach the server. Check your connection and try again."
  if (error instanceof SyntaxError) return "Unexpected server response. Try again."
  return error instanceof Error && error.message ? error.message : fallback
}

function loginFailure(status: number) {
  if (status === 429) return new Error("Too many attempts. Wait before trying again.")
  if (status === 403) return new Error("Sign-in is not allowed. Check your access.")
  if (status === 404) return new Error("Sign-in endpoint unavailable. Check the server configuration.")
  if (status >= 500) return new Error("Sign-in is temporarily unavailable. Try again later.")
  return new Error("Sign-in failed. Try again.")
}

export function passkeyNameError(name: string) {
  const trimmed = name.trim()
  if (!trimmed) return "Enter a name for this passkey."
  // Match the server's Unicode code point limit, including emoji.
  return Array.from(trimmed).length > 100 ? "Use 100 characters or fewer." : ""
}

export async function login(passcode: string): Promise<string> {
  const res = await fetch(`${API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ passcode }),
    signal: AbortSignal.timeout(15000),
  })
  if (res.status === 400 || res.status === 401) {
    throw new PasscodeError("Incorrect passcode. Check it and try again.")
  }
  if (!res.ok) throw loginFailure(res.status)
  const { token } = await res.json()
  if (typeof token !== "string" || !token) throw new Error("Missing session. Try signing in again.")
  setToken(token)
  return token
}

export async function refreshToken(signal?: AbortSignal): Promise<string | null> {
  const token = getToken()
  if (!token) return null
  if (isTokenExpired(token)) return null

  try {
    const res = await fetch(`${API}/api/auth/refresh`, {
      signal,
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return null
    const { token: newToken } = await res.json()
    if (signal?.aborted || getToken() !== token) return getToken()
    setToken(newToken)
    return newToken
  } catch {
    return null
  }
}


function bufferToBase64url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let str = ""
  for (const b of bytes) str += String.fromCharCode(b)
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

function base64urlToBuffer(b64url: string): ArrayBuffer {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/")
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4)
  const str = atob(padded)
  const bytes = new Uint8Array(str.length)
  for (let i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i)
  return bytes.buffer
}

// Recursively converts base64url-encoded fields in WebAuthn options into ArrayBuffers.
function decodeCreationOptions(options: CreationOptionsJSON): CredentialCreationOptions {
  const source = options.publicKey
  const publicKey: PublicKeyCredentialCreationOptions = {
    ...source,
    challenge: base64urlToBuffer(source.challenge),
    user: { ...source.user, id: base64urlToBuffer(source.user.id) },
    excludeCredentials: source.excludeCredentials?.map((c) => ({
      ...c,
      id: base64urlToBuffer(c.id),
    })),
  }
  return { publicKey }
}

function decodeRequestOptions(options: RequestOptionsJSON): CredentialRequestOptions {
  const source = options.publicKey
  const publicKey: PublicKeyCredentialRequestOptions = {
    ...source,
    challenge: base64urlToBuffer(source.challenge),
    allowCredentials: source.allowCredentials?.map((c) => ({
      ...c,
      id: base64urlToBuffer(c.id),
    })),
  }
  return { publicKey }
}

function encodeCreationResponse(cred: PublicKeyCredential) {
  const response = cred.response as AuthenticatorAttestationResponse
  return {
    id: cred.id,
    rawId: bufferToBase64url(cred.rawId),
    type: cred.type,
    response: {
      clientDataJSON: bufferToBase64url(response.clientDataJSON),
      attestationObject: bufferToBase64url(response.attestationObject),
    },
  }
}

function encodeAssertionResponse(cred: PublicKeyCredential) {
  const response = cred.response as AuthenticatorAssertionResponse
  return {
    id: cred.id,
    rawId: bufferToBase64url(cred.rawId),
    type: cred.type,
    response: {
      clientDataJSON: bufferToBase64url(response.clientDataJSON),
      authenticatorData: bufferToBase64url(response.authenticatorData),
      signature: bufferToBase64url(response.signature),
      userHandle: response.userHandle ? bufferToBase64url(response.userHandle) : undefined,
    },
  }
}

export async function checkPasskeyAvailable(): Promise<boolean> {
  try {
    const res = await fetch(`${API}/passkey/available`, { signal: AbortSignal.timeout(15000) })
    if (!res.ok) return false
    const { available } = await res.json()
    return !!available
  } catch {
    return false
  }
}

export async function registerPasskey(name: string): Promise<void> {
  const trimmed = name.trim()
  const error = passkeyNameError(trimmed)
  if (error) throw new Error(error)
  if (!navigator.credentials?.create) throw new Error("Passkeys require a supported browser and a secure connection.")

  const { sessionId, options } = await apiFetch<{ sessionId: string; options: CreationOptionsJSON }>(
    "/api/passkey/register/begin",
    { method: "POST", signal: AbortSignal.timeout(15000) }
  )

  const credential = (await navigator.credentials.create(
    decodeCreationOptions(options)
  )) as PublicKeyCredential | null
  if (!credential) throw new Error("Passkey registration was cancelled")

  const params = new URLSearchParams({ sessionId, name: trimmed })
  await apiFetch(`/api/passkey/register/finish?${params.toString()}`, {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify(encodeCreationResponse(credential)),
  })
}

export async function listPasskeys(): Promise<PasskeyInfo[]> {
  const { passkeys } = await apiFetch<{ passkeys: PasskeyInfo[] }>("/api/passkey/list", { signal: AbortSignal.timeout(15000) })
  if (!Array.isArray(passkeys) || !passkeys.every(p => typeof p?.id === "string" && typeof p.name === "string")) throw new Error("Invalid passkey list")
  return passkeys
}

export async function deletePasskey(id: string): Promise<void> {
  await apiFetch(`/api/passkey/${encodeURIComponent(id)}`, { method: "DELETE", signal: AbortSignal.timeout(15000) })
}

export async function loginWithPasskey(): Promise<string> {
  if (!navigator.credentials?.get) throw new Error("Passkeys require a supported browser and a secure connection.")
  const beginRes = await fetch(`${API}/passkey/login/begin`, { method: "POST", signal: AbortSignal.timeout(15000) })
  if (!beginRes.ok) throw loginFailure(beginRes.status)
  const { sessionId, options } = await beginRes.json() as {
    sessionId: string
    options: RequestOptionsJSON
  }

  const credential = (await navigator.credentials.get(
    decodeRequestOptions(options)
  )) as PublicKeyCredential | null
  if (!credential) throw new Error("Passkey login was cancelled")

  const finishRes = await fetch(
    `${API}/passkey/login/finish?sessionId=${encodeURIComponent(sessionId)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify(encodeAssertionResponse(credential)),
    }
  )
  if (!finishRes.ok) throw loginFailure(finishRes.status)
  const { token } = await finishRes.json()
  if (typeof token !== "string" || !token) throw new Error("Missing session. Try signing in again.")
  setToken(token)
  return token
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getToken()
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  })
  if (res.status === 401) {
    clearToken()
    window.location.href = "/login"
    throw new Error("Unauthorized")
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.error ?? `API error ${res.status}`)
  }
  return res.json()
}
