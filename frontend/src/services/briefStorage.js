const STORAGE_KEY = "briefready.savedBriefs";
const safeAnswers = (answers) => answers && typeof answers === "object" && !Array.isArray(answers)
  ? Object.fromEntries(Object.entries(answers).filter(([, value]) => typeof value === "string"))
  : {};

export function loadBriefs() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((brief) => brief && typeof brief === "object" && typeof brief.id === "string")
      .map((brief) => ({
        ...brief,
        request: typeof brief.request === "string" ? brief.request : "",
        title: typeof brief.title === "string" ? brief.title : "Untitled brief",
        answers: safeAnswers(brief.answers),
        refined: typeof brief.refined === "string" ? brief.refined : "",
      }));
  }
  catch { return []; }
}

export function storeBriefs(briefs) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(briefs)); return true; }
  catch { return false; }
}

