import { addBookmark, updateBookmark, findByUrl, getKnownTags, DuplicateBookmarkError } from "./state.js";
import { fetchSiteInfo, SiteInfoError } from "./siteInfoClient.js";
import { ensureApiConfigured } from "./apiConfigForm.js";
import { showToast } from "./toast.js";

const MAX_DESCRIPTION = 200;

let mode = "add"; // "add" | "edit"
let editingId = null;
let currentTags = [];
let currentThumbnailType = "none";

function el(id) {
  return document.getElementById(id);
}

export function initBookmarkForm() {
  el("add-url-form").addEventListener("submit", onAddSubmit);
  el("bookmark-form").addEventListener("submit", onSaveSubmit);
  el("bookmark-form-cancel").addEventListener("click", closeFormModal);
  el("tag-input").addEventListener("keydown", onTagInputKeydown);
  el("bookmark-description").addEventListener("input", updateDescriptionCounter);
  el("bookmark-thumbnail").addEventListener("input", onThumbnailInput);
}

async function onAddSubmit(e) {
  e.preventDefault();
  const input = el("add-url-input");
  const rawUrl = input.value.trim();

  let parsed;
  try {
    parsed = new URL(rawUrl);
    if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("invalid scheme");
  } catch {
    showToast("有効なURL（http/https）を入力してください", "error");
    return;
  }

  if (findByUrl(rawUrl)) {
    showToast("このURLはすでに登録されています", "error");
    return;
  }

  const configured = await ensureApiConfigured();
  if (!configured) return;

  input.disabled = true;
  showToast("サイト情報を取得しています…", "info");

  let siteInfo;
  try {
    siteInfo = await fetchSiteInfo(rawUrl);
  } catch (err) {
    if (!(err instanceof SiteInfoError)) throw err;

    if (err.code === "UNAUTHORIZED") {
      showToast(err.message, "error");
      input.disabled = false;
      return;
    }

    showToast(`${err.message}。手動で入力してください`, "info");
    siteInfo = { title: "", description: "", thumbnail: null, thumbnailType: "none" };
  }
  input.disabled = false;

  mode = "add";
  editingId = null;
  currentTags = [];
  openFormModal({ url: rawUrl, ...siteInfo });
  input.value = "";
}

export function openEditForm(bookmark) {
  mode = "edit";
  editingId = bookmark.id;
  currentTags = [...bookmark.tags];
  openFormModal(bookmark);
}

function openFormModal(data) {
  el("bookmark-form-title-heading").textContent = mode === "add" ? "ブックマークを追加" : "ブックマークを編集";
  el("bookmark-form-url").textContent = data.url;
  el("bookmark-title").value = data.title || "";
  el("bookmark-description").value = (data.description || "").slice(0, MAX_DESCRIPTION);
  el("bookmark-thumbnail").value = data.thumbnail || "";
  currentThumbnailType = data.thumbnailType || "none";
  currentTags = data.tags ? [...data.tags] : currentTags;

  updateThumbnailPreview();
  updateDescriptionCounter();
  renderTagChips();
  renderTagSuggestions();

  el("modal-bookmark-form").classList.remove("hidden");
  el("bookmark-title").focus();
}

function closeFormModal() {
  el("modal-bookmark-form").classList.add("hidden");
}

function updateDescriptionCounter() {
  const value = el("bookmark-description").value;
  el("description-counter").textContent = `${value.length}/${MAX_DESCRIPTION}`;
}

function onThumbnailInput() {
  currentThumbnailType = el("bookmark-thumbnail").value.trim() ? "og_image" : "none";
  updateThumbnailPreview();
}

function updateThumbnailPreview() {
  const url = el("bookmark-thumbnail").value.trim();
  const img = el("thumbnail-preview");
  const badge = el("thumbnail-type-badge");

  if (url) {
    img.src = url;
    img.classList.remove("hidden");
  } else {
    img.removeAttribute("src");
    img.classList.add("hidden");
  }

  const labels = { og_image: "OGP画像", favicon: "favicon代替", none: "画像なし" };
  badge.textContent = labels[currentThumbnailType] || labels.none;
}

function renderTagChips() {
  const container = el("tag-chips");
  container.innerHTML = "";
  currentTags.forEach((tag) => {
    const chip = document.createElement("span");
    chip.className = "inline-flex items-center gap-1 bg-slate-200 text-slate-800 text-xs px-2 py-1 rounded-full";

    const label = document.createElement("span");
    label.textContent = tag;

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.textContent = "×";
    removeBtn.className = "text-slate-500 hover:text-red-600 leading-none";
    removeBtn.addEventListener("click", () => {
      currentTags = currentTags.filter((t) => t !== tag);
      renderTagChips();
    });

    chip.append(label, removeBtn);
    container.appendChild(chip);
  });
}

function renderTagSuggestions() {
  const datalist = el("tag-suggestions");
  datalist.innerHTML = "";
  getKnownTags().forEach((tag) => {
    const option = document.createElement("option");
    option.value = tag;
    datalist.appendChild(option);
  });
}

function onTagInputKeydown(e) {
  if (e.key !== "Enter" && e.key !== ",") return;
  e.preventDefault();
  const input = e.target;
  const value = input.value.trim().replace(/,$/, "");
  if (value && !currentTags.includes(value)) {
    currentTags.push(value);
    renderTagChips();
  }
  input.value = "";
}

function onSaveSubmit(e) {
  e.preventDefault();

  const payload = {
    title: el("bookmark-title").value.trim(),
    description: el("bookmark-description").value.trim().slice(0, MAX_DESCRIPTION),
    thumbnail: el("bookmark-thumbnail").value.trim() || null,
    thumbnailType: currentThumbnailType,
    tags: [...currentTags],
  };

  if (!payload.title) {
    showToast("タイトルを入力してください", "error");
    return;
  }

  try {
    if (mode === "add") {
      addBookmark({ url: el("bookmark-form-url").textContent, ...payload });
      showToast("ブックマークを追加しました", "success");
    } else {
      updateBookmark(editingId, payload);
      showToast("ブックマークを更新しました", "success");
    }
    closeFormModal();
  } catch (err) {
    if (err instanceof DuplicateBookmarkError) {
      showToast("このURLはすでに登録されています", "error");
    } else {
      throw err;
    }
  }
}
