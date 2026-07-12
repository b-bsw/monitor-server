const TOKEN_KEY = "monitor_token"
const API = process.env.NEXT_PUBLIC_API_URL ?? ""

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
