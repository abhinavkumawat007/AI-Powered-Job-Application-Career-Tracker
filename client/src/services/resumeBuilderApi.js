import api from "./api";

export async function listResumes({
  page = 1,
  limit = 20,
  search = "",
  sort = "updated_desc",
  signal,
} = {}) {
  const params = { page, limit, sort };
  if (typeof search === "string" && search.trim()) {
    params.search = search.trim();
  }
  const response = await api.get("/api/resumes", {
    params,
    signal,
  });
  return response.data;
}

export async function createResume(
  payload = {},
  { signal, idempotencyKey = null } = {}
) {
  const headers = idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined;
  const response = await api.post("/api/resumes", payload, { signal, headers });
  return response.data;
}

export async function duplicateResumeById(
  resumeId,
  payload = {},
  { signal, idempotencyKey = null } = {}
) {
  const headers = idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined;
  const response = await api.post(`/api/resumes/${resumeId}/duplicate`, payload, {
    signal,
    headers,
  });
  return response.data;
}

export async function previewResumeImport(file, { signal } = {}) {
  const formData = new FormData();
  formData.append("resume", file);
  const response = await api.post("/api/resumes/import/preview", formData, {
    signal,
  });
  return response.data;
}

export async function getResumeById(resumeId, { signal } = {}) {
  const response = await api.get(`/api/resumes/${resumeId}`, { signal });
  return response.data;
}

export async function updateResumeById(resumeId, patchPayload, { signal } = {}) {
  const response = await api.patch(`/api/resumes/${resumeId}`, patchPayload, {
    signal,
  });
  return response.data;
}

export async function deleteResumeById(resumeId, { signal } = {}) {
  const response = await api.delete(`/api/resumes/${resumeId}`, { signal });
  return response.data;
}
