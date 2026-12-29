import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";

const TERMS_VERSION = "1.0";
const PRIVACY_VERSION = "1.0";

export default function Signup() {
  const { signup, loading } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    full_name: "",
    email: "",
    password: "",
    confirm_password: "",
    phone_number: "",
    terms_accepted: false,
    privacy_accepted: false,
  });

  const [error, setError] = useState("");

  function updateField(event) {
    const { name, value, checked, type } = event.target;

    setForm((current) => ({
      ...current,
      [name]: type === "checkbox" ? checked : value,
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (form.password !== form.confirm_password) {
      setError("Passwords do not match.");
      return;
    }

    if (!form.terms_accepted || !form.privacy_accepted) {
      setError("Please accept both the Terms of Service and Privacy Policy.");
      return;
    }

    try {
      await signup({
        ...form,
        phone_number: form.phone_number.trim() || null,
        terms_version: TERMS_VERSION,
        privacy_version: PRIVACY_VERSION,
      });

      navigate("/verify-email", {
        replace: true,
        state: { email: form.email },
      });
    } catch (err) {
      setError(err.message || "Account creation failed.");
    }
  }

  return (
    <main className="min-h-screen bg-[#050b09] text-slate-100 flex items-center justify-center p-5">
      <section className="w-full max-w-lg rounded-2xl border border-emerald-400/20 bg-[#0b1511] p-8 shadow-2xl">
        <header className="mb-7">
          <p className="text-xs uppercase tracking-[0.3em] text-emerald-400">
            CLARIFORGE / INTELLIGENCE
          </p>

          <h1 className="mt-4 text-3xl font-semibold">
            Create your account.
          </h1>

          <p className="mt-2 text-sm text-slate-400">
            Start turning vague ideas into clear briefs.
          </p>
        </header>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-2 block text-sm">Full name *</label>
            <input
              name="full_name"
              value={form.full_name}
              onChange={updateField}
              required
              minLength={2}
              maxLength={120}
              autoComplete="name"
              className="w-full rounded-lg border border-white/10 bg-black/30 px-4 py-3 outline-none focus:border-emerald-400"
              placeholder="Your full name"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm">Email address *</label>
            <input
              type="email"
              name="email"
              value={form.email}
              onChange={updateField}
              required
              autoComplete="email"
              className="w-full rounded-lg border border-white/10 bg-black/30 px-4 py-3 outline-none focus:border-emerald-400"
              placeholder="you@example.com"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm">Phone number (optional)</label>
            <input
              type="tel"
              name="phone_number"
              value={form.phone_number}
              onChange={updateField}
              autoComplete="tel"
              maxLength={20}
              className="w-full rounded-lg border border-white/10 bg-black/30 px-4 py-3 outline-none focus:border-emerald-400"
              placeholder="+91..."
            />
          </div>

          <div>
            <label className="mb-2 block text-sm">Password *</label>
            <input
              type="password"
              name="password"
              value={form.password}
              onChange={updateField}
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              className="w-full rounded-lg border border-white/10 bg-black/30 px-4 py-3 outline-none focus:border-emerald-400"
              placeholder="At least 8 characters"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm">Confirm password *</label>
            <input
              type="password"
              name="confirm_password"
              value={form.confirm_password}
              onChange={updateField}
              required
              autoComplete="new-password"
              className="w-full rounded-lg border border-white/10 bg-black/30 px-4 py-3 outline-none focus:border-emerald-400"
              placeholder="Enter password again"
            />
          </div>

          <label className="flex items-start gap-3 text-sm text-slate-400">
            <input type="checkbox" name="terms_accepted" checked={form.terms_accepted} onChange={updateField} required className="mt-1 accent-emerald-400" />
            <span>I accept the <Link to="/terms" className="text-emerald-400 underline">Terms of Service</Link>.</span>
          </label>
          <label className="flex items-start gap-3 text-sm text-slate-400">
            <input type="checkbox" name="privacy_accepted" checked={form.privacy_accepted} onChange={updateField} required className="mt-1 accent-emerald-400" />
            <span>I acknowledge the <Link to="/privacy" className="text-emerald-400 underline">Privacy Policy</Link>.</span>
          </label>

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
            {loading ? "Creating account..." : "Create account"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-400">
          Already registered?{" "}
          <Link to="/login" className="text-emerald-400 hover:underline">
            Sign in
          </Link>
        </p>
      </section>
    </main>
  );
}
