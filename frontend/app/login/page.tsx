"use client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useState, useEffect, useRef } from "react";
import {
  authMessage,
  PasscodeError,
  login,
  getToken,
  isTokenExpired,
  checkPasskeyAvailable,
  loginWithPasskey,
} from "@/lib/auth";

export default function LoginPage() {
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [pending, setPending] = useState<"passcode" | "passkey" | null>(null);
  const busy = useRef(false);
  const [passkeyAvailable, setPasskeyAvailable] = useState(false);
  const checked = useRef(false);

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    const token = getToken();
    if (token && !isTokenExpired(token)) {
      window.location.replace("/dashboard");
      return;
    }
    checkPasskeyAvailable().then(setPasskeyAvailable);
  }, []);

  async function signIn(method: "passcode" | "passkey") {
    if (busy.current) return;
    busy.current = true;
    setError("");
    setInvalid(false);
    setPending(method);
    try {
      if (method === "passkey") await loginWithPasskey();
      else await login(passcode);
      window.location.replace("/dashboard");
    } catch (err) {
      setInvalid(err instanceof PasscodeError);
      setError(authMessage(err, "Sign-in failed. Try again."));
      setPending(null);
      busy.current = false;
    }
  }

  return (
    <main className="min-h-dvh bg-background flex items-center justify-center p-4">
      <Card className="w-full max-w-sm p-5">
        <div className="mb-5 text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-white/5 border border-white/10 mb-4">
            <svg
              className="w-6 h-6 text-zinc-300"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M5 12h14M12 5l7 7-7 7"
              />
            </svg>
          </div>
          <h1 className="monitor-heading">Server Monitor</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Enter your passcode to continue
          </p>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void signIn("passcode");
          }}
          className="space-y-4"
        >
          <Input
            type="password"
            value={passcode}
            onChange={(e) => {
              setPasscode(e.target.value);
              setInvalid(false);
              setError("");
            }}
            required
            readOnly={!!pending}
            aria-invalid={invalid}
            aria-describedby={invalid ? "login-error" : undefined}
            aria-label="Passcode"
            autoComplete="current-password"
            placeholder="Passcode"
            autoFocus
            className="w-full"
          />

          {error && (
            <div
              id="login-error"
              role="alert"
              className="wrap-anywhere rounded-lg bg-red-500/10 border border-red-500/20 px-3 py-2 text-sm text-red-400"
            >
              {error}
            </div>
          )}

          <Button
            type="submit"
            disabled={!!pending || !passcode}
            className="w-full"
          >
            {pending === "passcode" ? "Authenticating…" : "Enter"}
          </Button>
        </form>

        {passkeyAvailable && (
          <Button
            variant="outline"
            type="button"
            onClick={() => void signIn("passkey")}
            disabled={!!pending}
            className="mt-3 w-full"
          >
            {pending === "passkey"
              ? "Waiting for passkey…"
              : "Sign in with passkey"}
          </Button>
        )}
      </Card>
    </main>
  );
}
