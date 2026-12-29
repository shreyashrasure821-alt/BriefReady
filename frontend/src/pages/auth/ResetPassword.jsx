import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { resetPassword } from "../../services/authApi";

export default function ResetPassword() {
  const token = new URLSearchParams(useLocation().search).get("token") || "";
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  async function submit(event) {
    event.preventDefault(); setError(""); setMessage("");
    if (password !== confirmPassword) { setError("Passwords do not match."); return; }
    setLoading(true);
    try { setMessage((await resetPassword({ token, password, confirm_password: confirmPassword })).message); }
    catch (requestError) { setError(requestError.message); }
    finally { setLoading(false); }
  }
  return <main className="min-h-screen bg-[#050b09] text-slate-100 flex items-center justify-center p-6"><section className="w-full max-w-md rounded-2xl border border-emerald-400/20 bg-[#0b1511] p-8 shadow-2xl">
    <p className="text-xs uppercase tracking-[0.3em] text-emerald-400">BRIEFREADY / ACCOUNT SECURITY</p><h1 className="mt-4 text-3xl font-semibold">Choose a new password.</h1>
    {!token ? <p role="alert" className="mt-4 text-sm text-red-400">This reset link is missing its token. Request another link.</p> : <form onSubmit={submit} className="mt-7 space-y-4">
      <label className="block text-sm">New password<input type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-black/30 px-4 py-3 outline-none focus:border-emerald-400" /></label>
      <label className="block text-sm">Confirm new password<input type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-black/30 px-4 py-3 outline-none focus:border-emerald-400" /></label>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}{message && <p role="status" className="text-sm text-emerald-300">{message} <Link to="/login" className="underline">Sign in</Link>.</p>}
      <button disabled={loading || Boolean(message)} className="w-full rounded-lg bg-emerald-400 py-3 font-semibold text-black disabled:opacity-50">{loading ? "Updating..." : "Update password"}</button>
    </form>}
    {!token && <Link to="/forgot-password" className="mt-5 inline-block text-emerald-400 hover:underline">Request another link</Link>}
  </section></main>;
}
