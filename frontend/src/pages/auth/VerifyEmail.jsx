import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  resendVerification,
  verifyEmail,
} from "../../services/authApi";

export default function VerifyEmail() {
  const location = useLocation();

  const token = new URLSearchParams(location.search).get("token");
  const [email, setEmail] = useState(location.state?.email || "");

  const [status, setStatus] = useState(token ? "verifying" : "waiting");
  const [message, setMessage] = useState("");
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (!token) return;

    let active = true;

    verifyEmail(token)
      .then((data) => {
        if (active) {
          setStatus("success");
          setMessage(data.message);
        }
      })
      .catch((error) => {
        if (active) {
          setStatus("error");
          setMessage(error.message);
        }
      });

    return () => {
      active = false;
    };
  }, [token]);

  async function handleResend() {
    if (!email) return;

    setResending(true);
    setMessage("");

    try {
      const data = await resendVerification(email);
      setMessage(data.message);
    } catch (error) {
      setMessage(error.message || "Unable to resend verification email.");
    } finally {
      setResending(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#050b09] text-slate-100 flex items-center justify-center p-6">
      <section className="w-full max-w-md rounded-2xl border border-emerald-400/20 bg-[#0b1511] p-8 text-center shadow-2xl">
        <p className="text-xs uppercase tracking-[0.3em] text-emerald-400">
          BRIEFREADY / ACCOUNT SECURITY
        </p>

        <div className="my-7 text-5xl" aria-hidden="true">
          {status === "success"
            ? "✓"
            : status === "error"
              ? "!"
              : "✉"}
        </div>

        <h1 className="text-2xl font-semibold">
          {status === "verifying"
            ? "Verifying your email..."
            : status === "success"
              ? "Email verified."
              : status === "error"
                ? "Verification unsuccessful."
                : "Check your inbox."}
        </h1>

        <p className="mt-3 text-sm leading-6 text-slate-400">
          {status === "waiting"
            ? "We have created your account. Open the verification link sent to your email address."
            : message}
        </p>

        {status === "success" && (
          <Link
            to="/login"
            className="mt-7 inline-block w-full rounded-lg bg-emerald-400 py-3 font-semibold text-black hover:bg-emerald-300"
          >
            Continue to login
          </Link>
        )}

        {(status === "waiting" || status === "error") && (
          <div className="mt-7 space-y-3">
            {!email && (
              <label className="block text-left text-sm text-slate-300">
                Account email address
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  className="mt-2 w-full rounded-lg border border-white/10 bg-black/30 px-4 py-3 text-slate-100 outline-none focus:border-emerald-400"
                />
              </label>
            )}

            <button
              type="button"
              onClick={handleResend}
              disabled={resending || !email.trim()}
              className="w-full rounded-lg border border-emerald-400/30 py-3 text-emerald-300 disabled:opacity-50"
            >
              {resending ? "Sending..." : "Resend verification email"}
            </button>

            {status === "error" && (
              <Link
                to="/login"
                className="block rounded-lg bg-emerald-400 py-3 font-semibold text-black"
              >
                Go to login
              </Link>
            )}
          </div>
        )}

        <p className="mt-7 text-xs text-slate-500">
          Secure account verification · ClariForge
        </p>
      </section>
    </main>
  );
}
