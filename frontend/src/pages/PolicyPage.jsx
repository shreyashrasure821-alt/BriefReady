import { Link } from "react-router-dom";

const policies = {
  terms: {
    label: "Terms of Service",
    updated: "Version 1.0 · December 2026",
    sections: [
      ["Using BriefReady", "BriefReady helps turn project requests into working briefs. You are responsible for reviewing generated analysis, clarifications, and implementation decisions before relying on them."],
      ["Your account", "Keep your sign-in details private and provide accurate account information. Email verification is required to use the workspace."],
      ["Your content", "You retain responsibility for the project content you submit. Do not submit information you are not authorized to share."],
      ["Availability and changes", "The service may change as the product develops. AI output can be incomplete or incorrect and should be reviewed by a person."],
      ["Account closure", "You can request account deletion from account settings. Deletion removes your stored account and briefs."],
    ],
  },
  privacy: {
    label: "Privacy Policy",
    updated: "Version 1.0 · December 2026",
    sections: [
      ["Information stored", "BriefReady stores the name, email address, optional phone number, and authentication records needed to operate an account. Briefs, clarifications, notes, and analysis are stored in the application database when saved."],
      ["Project requests and AI analysis", "When you request analysis, the project request is sent to the configured AI service for processing. Avoid including secrets or personal information that is not needed for the brief."],
      ["Email", "The service uses the configured email provider to send account verification and password reset messages."],
      ["Security and sessions", "Passwords are stored as Argon2 hashes. Short-lived access tokens are held in application memory; persistent refresh credentials use HttpOnly cookies."],
      ["Your choices", "You can update account details or request deletion from account settings. Contact the BriefReady team through the channel provided with your deployment for privacy questions."],
    ],
  },
};

export default function PolicyPage({ kind }) {
  const policy = policies[kind];
  return <main className="min-h-screen bg-[#050b09] px-5 py-12 text-slate-100"><article className="mx-auto max-w-3xl rounded-2xl border border-emerald-400/15 bg-[#0b1511] p-7 shadow-2xl sm:p-10">
    <Link to="/signup" className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-400">BriefReady · {policy.label}</Link>
    <h1 className="mt-5 text-4xl font-semibold tracking-tight">{policy.label}</h1><p className="mt-2 text-sm text-slate-500">{policy.updated}</p>
    <p className="mt-7 rounded-lg border border-amber-400/20 bg-amber-400/5 p-4 text-sm leading-6 text-amber-100/80">This is the product’s current informational policy text. Review it with appropriate counsel before using BriefReady in a public or commercial deployment.</p>
    <div className="mt-8 space-y-7">{policy.sections.map(([title, body]) => <section key={title}><h2 className="text-lg font-semibold text-slate-100">{title}</h2><p className="mt-2 text-sm leading-7 text-slate-400">{body}</p></section>)}</div>
    <Link to="/signup" className="mt-9 inline-block rounded-lg bg-emerald-400 px-5 py-3 text-sm font-semibold text-black">Return to signup</Link>
  </article></main>;
}
