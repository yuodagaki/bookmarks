import { initApiConfigForm, openApiConfigForm } from "./apiConfigForm.js";
import { initBookmarkForm } from "./bookmarkForm.js";
import { initBookmarkList } from "./bookmarkList.js";
import { initTagFilter } from "./tagFilter.js";
import { initYmlIO } from "./ymlIO.js";

initApiConfigForm();
initTagFilter();
initBookmarkList();
initBookmarkForm();
initYmlIO();

document.getElementById("settings-btn").addEventListener("click", () => {
  openApiConfigForm();
});
