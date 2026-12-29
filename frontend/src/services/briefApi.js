import { authorizedRequest } from "./authApi";

export const listBriefs = (query = "") => authorizedRequest(`/briefs${query ? `?q=${encodeURIComponent(query)}` : ""}`);
export const createBrief = (brief) => authorizedRequest("/briefs", { method: "POST", body: JSON.stringify(brief) });
export const updateBrief = (id, patch) => authorizedRequest(`/briefs/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
export const deleteBrief = (id) => authorizedRequest(`/briefs/${id}`, { method: "DELETE" });
