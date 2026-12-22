const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000").replace(/\/$/, "");

export async function checkBackendHealth() {
  const response = await fetch(`${API_BASE_URL}/health`);

  if (!response.ok) {
    throw new Error("Backend connection failed");
  }

  return await response.json();
}

export async function analyzeProjectRequest(projectRequest) {
  const response = await fetch(`${API_BASE_URL}/api/v1/analyze`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      project_request: projectRequest,
    }),
  });

  let data;
  try { data = await response.json(); }
  catch { throw new Error("The analysis service returned an unreadable response."); }

  if (!response.ok) {
    throw new Error(
      data.detail || "Analysis failed. Please try again."
    );
  }

  return data;
}
