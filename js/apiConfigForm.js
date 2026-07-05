import { getApiConfig, setApiConfig, isApiConfigured } from "./state.js";

let resolveOpen = null;

function el(id) {
  return document.getElementById(id);
}

export function initApiConfigForm() {
  el("api-config-cancel").addEventListener("click", () => closeModal(false));
  el("api-config-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const baseUrl = el("api-config-base-url").value.trim();
    const token = el("api-config-token").value.trim();
    if (!baseUrl || !token) return;
    setApiConfig(baseUrl, token);
    closeModal(true);
  });
}

function closeModal(saved) {
  el("modal-api-config").classList.add("hidden");
  if (resolveOpen) {
    resolveOpen(saved);
    resolveOpen = null;
  }
}

export function openApiConfigForm() {
  const current = getApiConfig();
  el("api-config-base-url").value = current.workerBaseUrl;
  el("api-config-token").value = current.apiToken;
  el("modal-api-config").classList.remove("hidden");
  el("api-config-base-url").focus();
  return new Promise((resolve) => {
    resolveOpen = resolve;
  });
}

export function ensureApiConfigured() {
  if (isApiConfigured()) return Promise.resolve(true);
  return openApiConfigForm();
}
