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

export async function login(passcode: string): Promise<string> {
  const res = await fetch(`${API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ passcode }),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.error ?? "Login failed")
  }
  const { token } = await res.json()
  setToken(token)
  return token
}

export async function refreshToken(): Promise<string | null> {
  const token = getToken()
  if (!token) return null
  if (isTokenExpired(token)) return null

  try {
    const res = await fetch(`${API}/api/auth/refresh`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return null
    const { token: newToken } = await res.json()
    setToken(newToken)
    return newToken
  } catch {
    return null
  }
}

export async function killProcess(pid: number, force: boolean): Promise<void> {
  await apiFetch("/api/process/kill", {
    method: "POST",
    body: JSON.stringify({ pid, force }),
  })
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
    const res = await fetch(`${API}/passkey/available`)
    if (!res.ok) return false
    const { available } = await res.json()
    return !!available
  } catch {
    return false
  }
}

export async function registerPasskey(name: string): Promise<void> {
  const trimmed = name.trim()
  if (!trimmed) throw new Error("Please enter a name for this passkey")

  const { sessionId, options } = await apiFetch<{ sessionId: string; options: CreationOptionsJSON }>(
    "/api/passkey/register/begin",
    { method: "POST" }
  )

  const credential = (await navigator.credentials.create(
    decodeCreationOptions(options)
  )) as PublicKeyCredential | null
  if (!credential) throw new Error("Passkey registration was cancelled")

  const params = new URLSearchParams({ sessionId, name: trimmed })
  await apiFetch(`/api/passkey/register/finish?${params.toString()}`, {
    method: "POST",
    body: JSON.stringify(encodeCreationResponse(credential)),
  })
}

export async function listPasskeys(): Promise<PasskeyInfo[]> {
  const { passkeys } = await apiFetch<{ passkeys: PasskeyInfo[] }>("/api/passkey/list")
  return passkeys
}

export async function deletePasskey(id: string): Promise<void> {
  await apiFetch(`/api/passkey/${encodeURIComponent(id)}`, { method: "DELETE" })
}

export async function loginWithPasskey(): Promise<string> {
  const beginRes = await fetch(`${API}/passkey/login/begin`, { method: "POST" })
  if (!beginRes.ok) {
    const body = await beginRes.json().catch(() => ({}))
    throw new Error(body.error ?? "Passkey login failed")
  }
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
      body: JSON.stringify(encodeAssertionResponse(credential)),
    }
  )
  if (!finishRes.ok) {
    const body = await finishRes.json().catch(() => ({}))
    throw new Error(body.error ?? "Passkey login failed")
  }
  const { token } = await finishRes.json()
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
