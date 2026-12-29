import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";

export default function Login() {
  const { login, loading } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    try {
      await login(email, password, rememberMe);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(err.message || "Login failed.");
    }
  }

  return (
    <main className="min-h-screen bg-[#050b09] text-slate-100 flex items-center justify-center p-6">
      <section className="w-full max-w-md rounded-2xl border border-emerald-400/20 bg-[#0b1511] p-8 shadow-2xl">
        <div className="mb-8">
          <p className="text-xs uppercase tracking-[0.3em] text-emerald-400">
            CLARIFORGE / INTELLIGENCE
          </p>
          <h1 className="mt-4 text-3xl font-semibold">
            Welcome back.
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            Sign in to continue to BriefReady.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="mb-2 block text-sm">Email address</label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full rounded-lg border border-white/10 bg-black/30 px-4 py-3 outline-none focus:border-emerald-400"
              placeholder="you@example.com"
            />
          </div>

          <div className="flex items-center justify-between gap-3 text-sm">
            <label className="flex items-center gap-2 text-slate-400">
              <input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} className="accent-emerald-400" />
              Remember me
            </label>
            <Link to="/forgot-password" className="text-emerald-400 hover:underline">Forgot password?</Link>
          </div>

          <div>
            <label className="mb-2 block text-sm">Password</label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full rounded-lg border border-white/10 bg-black/30 px-4 py-3 outline-none focus:border-emerald-400"
              placeholder="Enter your password"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-emerald-400 py-3 font-semibold text-black transition hover:bg-emerald-300 disabled:opacity-50"
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-400">
          New to BriefReady?{" "}
          <Link to="/signup" className="text-emerald-400 hover:underline">
            Create account
          </Link>
        </p>
      </section>
    </main>
  );
}
