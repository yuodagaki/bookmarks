import { getKnownTags, onChange as onBookmarksChange } from "./state.js";

const listeners = new EventTarget();
const selectedTags = new Set();

export function initTagFilter() {
  onBookmarksChange(render);
  render();
}

export function getSelectedTags() {
  return Array.from(selectedTags);
}

export function onFilterChange(handler) {
  listeners.addEventListener("filter-changed", handler);
}

function render() {
  const container = document.getElementById("tag-filter");
  const tags = getKnownTags();
  container.innerHTML = "";

  if (tags.length === 0) {
    container.classList.add("hidden");
    return;
  }
  container.classList.remove("hidden");

  tags.forEach((tag) => {
    const active = selectedTags.has(tag);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = tag;
    btn.className = active
      ? "text-xs px-3 py-1 rounded-full bg-indigo-600 text-white"
      : "text-xs px-3 py-1 rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200";
    btn.addEventListener("click", () => {
      if (active) selectedTags.delete(tag);
      else selectedTags.add(tag);
      render();
      listeners.dispatchEvent(new Event("filter-changed"));
    });
    container.appendChild(btn);
  });
}
