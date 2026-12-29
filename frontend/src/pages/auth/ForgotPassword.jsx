import { useState } from "react";
import { Link } from "react-router-dom";
import { forgotPassword } from "../../services/authApi";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setLoading(true); setError(""); setMessage("");
    try { setMessage((await forgotPassword(email)).message); }
    catch (requestError) { setError(requestError.message); }
    finally { setLoading(false); }
  }
  return <main className="min-h-screen bg-[#050b09] text-slate-100 flex items-center justify-center p-6"><section className="w-full max-w-md rounded-2xl border border-emerald-400/20 bg-[#0b1511] p-8 shadow-2xl">
    <p className="text-xs uppercase tracking-[0.3em] text-emerald-400">BRIEFREADY / ACCOUNT SECURITY</p><h1 className="mt-4 text-3xl font-semibold">Reset your password.</h1><p className="mt-2 text-sm text-slate-400">Enter your account email. If it is eligible, we’ll send a time-limited reset link.</p>
    <form onSubmit={submit} className="mt-7 space-y-4"><label className="block text-sm">Email address<input type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-black/30 px-4 py-3 outline-none focus:border-emerald-400" /></label>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}{message && <p role="status" className="text-sm text-emerald-300">{message}</p>}
      <button disabled={loading} className="w-full rounded-lg bg-emerald-400 py-3 font-semibold text-black disabled:opacity-50">{loading ? "Requesting..." : "Send reset link"}</button>
    </form><Link to="/login" className="mt-6 inline-block text-sm text-emerald-400 hover:underline">Back to sign in</Link>
  </section></main>;
}
