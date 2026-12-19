const API_BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
const SESSION_STORAGE_KEY = "policylens_session_id";

function getSessionId() {
  let id = localStorage.getItem(SESSION_STORAGE_KEY);
  if (!id) {
    id =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
    localStorage.setItem(SESSION_STORAGE_KEY, id);
  }
  return id;
}

function sessionHeaders(extra = {}) {
  return {
    "X-Session-Id": getSessionId(),
    ...extra,
  };
}

export async function fetchPolicies() {
  const res = await fetch(`${API_BASE}/policies`, {
    headers: sessionHeaders(),
  });
  if (!res.ok) {
    throw new Error("Failed to load policies");
  }
  return res.json();
}

export async function loadSamplePolicy() {
  const res = await fetch(`${API_BASE}/policies/sample`, {
    method: "POST",
    headers: sessionHeaders(),
  });
  if (!res.ok) {
    let message = "Failed to load sample policy";
    try {
      const err = await res.json();
      message = err.detail || message;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  return res.json();
}

export async function deletePolicy(policyId) {
  const res = await fetch(`${API_BASE}/policies/${policyId}`, {
    method: "DELETE",
    headers: sessionHeaders(),
  });
  if (!res.ok) {
    throw new Error("Failed to delete policy");
  }
  return res.json();
}

export async function fetchPolicyBrief(policyId) {
  const res = await fetch(`${API_BASE}/policies/${policyId}/brief`, {
    method: "POST",
    headers: sessionHeaders(),
  });
  if (!res.ok) {
    let message = "Failed to generate policy summary";
    try {
      const err = await res.json();
      message = err.detail || message;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  return res.json();
}

export async function comparePolicies(policyAId, policyBId) {
  const res = await fetch(`${API_BASE}/policies/compare`, {
    method: "POST",
    headers: sessionHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ policy_a_id: policyAId, policy_b_id: policyBId }),
  });
  if (!res.ok) {
    let message = "Failed to compare policies";
    try {
      const err = await res.json();
      message = err.detail || message;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  return res.json();
}

export async function checkScenario(policyId, scenario) {
  const res = await fetch(`${API_BASE}/policies/${policyId}/check-scenario`, {
    method: "POST",
    headers: sessionHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ scenario }),
  });
  if (!res.ok) {
    let message = "Failed to check scenario";
    try {
      const err = await res.json();
      message = err.detail || message;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  return res.json();
}

/**
 * Upload a PDF with real XHR upload progress + embedding phase progress.
 * Returns { policy_id, filename, page_count, chunk_count }.
 */
export function uploadPolicyWithProgress(file, onProgress, signal) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let processingTimer = null;

    const cleanup = () => {
      if (processingTimer) clearInterval(processingTimer);
    };

    if (signal) {
      signal.addEventListener("abort", () => {
        cleanup();
        xhr.abort();
        reject(new DOMException("Upload cancelled", "AbortError"));
      });
    }

    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) {
        // Reserve 0..70% for network upload, 70..96% for Gemini embedding + pgvector insert
        const uploadPct = Math.round((event.loaded / event.total) * 70);
        onProgress(uploadPct, "uploading");
      }
    });

    xhr.upload.addEventListener("load", () => {
      let current = 72;
      onProgress(current, "processing");
      processingTimer = setInterval(() => {
        current = Math.min(96, current + 3);
        onProgress(current, "processing");
      }, 350);
    });

    xhr.addEventListener("load", () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100, "done");
        resolve(JSON.parse(xhr.responseText));
      } else {
        let message = "Upload failed";
        try {
          const err = JSON.parse(xhr.responseText);
          message = err.detail || message;
        } catch {
          // ignore parse error
        }
        reject(new Error(message));
      }
    });

    xhr.addEventListener("error", () => {
      cleanup();
      reject(new Error("Network error while uploading PDF"));
    });

    const formData = new FormData();
    formData.append("file", file);
    xhr.open("POST", `${API_BASE}/policies/upload`);
    xhr.setRequestHeader("X-Session-Id", getSessionId());
    xhr.send(formData);
  });
}

/**
 * Stream citations and answer tokens via Server-Sent Events from POST /ask/stream.
 */
export async function askPolicyStream(
  policyId,
  question,
  { onCitations, onToken, onDone, onError }
) {
  try {
    const res = await fetch(`${API_BASE}/ask/stream`, {
      method: "POST",
      headers: sessionHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ policy_id: policyId, question }),
    });

    if (!res.ok || !res.body) {
      throw new Error(`Request failed (${res.status})`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split("\n\n");
      buffer = events.pop() || "";

      for (const rawEvent of events) {
        const line = rawEvent.trim();
        if (!line.startsWith("data:")) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) continue;

        const payload = JSON.parse(jsonStr);
        if (payload.type === "citations") {
          onCitations?.(payload.citations || []);
        } else if (payload.type === "token") {
          onToken?.(payload.text || "");
        } else if (payload.type === "done") {
          onDone?.();
        }
      }
    }
  } catch (err) {
    onError?.(err);
  }
}
