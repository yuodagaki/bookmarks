const COLORS = {
  info: "bg-slate-800",
  error: "bg-red-600",
  success: "bg-emerald-600",
};

export function showToast(message, type = "info") {
  const container = document.getElementById("toast-container");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `${COLORS[type] || COLORS.info} text-white text-sm px-4 py-2 rounded shadow-lg mb-2 opacity-0 transition-opacity duration-200`;
  toast.textContent = message;
  container.appendChild(toast);

  requestAnimationFrame(() => toast.classList.remove("opacity-0"));
  setTimeout(() => {
    toast.classList.add("opacity-0");
    setTimeout(() => toast.remove(), 200);
  }, 3500);
}
