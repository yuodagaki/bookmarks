import { getBookmarks, removeBookmark, onChange as onBookmarksChange } from "./state.js";
import { getSelectedTags, onFilterChange } from "./tagFilter.js";
import { openEditForm } from "./bookmarkForm.js";
import { showToast } from "./toast.js";

const PLACEHOLDER_ICON =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2394a3b8' stroke-width='1.5'><rect x='3' y='3' width='18' height='18' rx='2'/><path d='M3 15l4-4 4 4 4-6 4 6'/><circle cx='8' cy='8' r='1.5' fill='%2394a3b8' stroke='none'/></svg>";

export function initBookmarkList() {
  onBookmarksChange(render);
  onFilterChange(render);
  render();
}

function render() {
  const container = document.getElementById("bookmark-list");
  const emptyState = document.getElementById("empty-state");
  const selectedTags = getSelectedTags();

  const bookmarks = getBookmarks().filter((b) => selectedTags.every((tag) => b.tags.includes(tag)));

  container.innerHTML = "";

  if (bookmarks.length === 0) {
    emptyState.classList.remove("hidden");
    return;
  }
  emptyState.classList.add("hidden");

  bookmarks.forEach((bookmark) => container.appendChild(renderCard(bookmark)));
}

function renderCard(bookmark) {
  const card = document.createElement("div");
  card.className = "bg-white rounded-lg shadow-sm border border-slate-200 overflow-hidden flex flex-col";

  const thumbLink = document.createElement("a");
  thumbLink.href = bookmark.url;
  thumbLink.target = "_blank";
  thumbLink.rel = "noopener noreferrer";
  thumbLink.className = "block bg-slate-50";

  const isFavicon = bookmark.thumbnailType === "favicon";
  const img = document.createElement("img");
  img.src = bookmark.thumbnail || PLACEHOLDER_ICON;
  img.alt = "";
  img.className = isFavicon ? "w-10 h-10 m-4 object-contain" : "w-full h-36 object-cover";
  img.addEventListener("error", () => {
    img.src = PLACEHOLDER_ICON;
    img.className = "w-10 h-10 m-4 object-contain";
  });
  thumbLink.appendChild(img);

  const body = document.createElement("div");
  body.className = "p-4 flex-1 flex flex-col gap-2";

  const title = document.createElement("h3");
  title.className = "font-semibold text-slate-900 line-clamp-2";
  const titleLink = document.createElement("a");
  titleLink.href = bookmark.url;
  titleLink.target = "_blank";
  titleLink.rel = "noopener noreferrer";
  titleLink.textContent = bookmark.title || bookmark.url;
  titleLink.className = "hover:underline";
  title.appendChild(titleLink);

  const description = document.createElement("p");
  description.className = "text-sm text-slate-600 line-clamp-3";
  description.textContent = bookmark.description || "";

  const tagRow = document.createElement("div");
  tagRow.className = "flex flex-wrap gap-1";
  bookmark.tags.forEach((tag) => {
    const chip = document.createElement("span");
    chip.className = "text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full";
    chip.textContent = tag;
    tagRow.appendChild(chip);
  });

  const actions = document.createElement("div");
  actions.className = "mt-auto flex gap-2 pt-2";

  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.textContent = "編集";
  editBtn.className = "text-xs px-3 py-1 rounded border border-slate-300 hover:bg-slate-50";
  editBtn.addEventListener("click", () => openEditForm(bookmark));

  const deleteBtn = document.createElement("button");
  deleteBtn.type = "button";
  deleteBtn.textContent = "削除";
  deleteBtn.className = "text-xs px-3 py-1 rounded border border-red-200 text-red-600 hover:bg-red-50";
  deleteBtn.addEventListener("click", () => {
    if (confirm(`「${bookmark.title || bookmark.url}」を削除しますか？`)) {
      removeBookmark(bookmark.id);
      showToast("削除しました", "success");
    }
  });

  actions.append(editBtn, deleteBtn);
  body.append(title, description, tagRow, actions);
  card.append(thumbLink, body);
  return card;
}
