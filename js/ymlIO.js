/* global jsyaml */
import { getBookmarks, getApiConfig, replaceAll, setApiConfig } from "./state.js";
import { showToast } from "./toast.js";

const SCHEMA_VERSION = 1;

export function initYmlIO() {
  document.getElementById("export-btn").addEventListener("click", exportYml);
  document.getElementById("import-input").addEventListener("change", onImportFile);
}

function exportYml() {
  const apiConfig = getApiConfig();
  const hasSecrets = Boolean(apiConfig.workerBaseUrl || apiConfig.apiToken);

  if (hasSecrets) {
    const proceed = confirm(
      "このファイルにはWorkerへの接続情報（トークン含む）が含まれます。\n" +
        "第三者と共有したり、公開リポジトリへコミットしたりしないでください。\n\n" +
        "エクスポートを続けますか？"
    );
    if (!proceed) return;
  }

  const data = {
    version: SCHEMA_VERSION,
    apiConfig: {
      workerBaseUrl: apiConfig.workerBaseUrl,
      apiToken: apiConfig.apiToken,
    },
    bookmarks: getBookmarks().map(({ id, ...rest }) => rest),
  };

  const ymlText = jsyaml.dump(data, { lineWidth: -1 });
  const blob = new Blob([ymlText], { type: "text/yaml" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = "your-bookmarks.yml";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  showToast("エクスポートしました", "success");
}

function onImportFile(e) {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    let data;
    try {
      data = jsyaml.load(reader.result);
    } catch {
      showToast("ymlの解析に失敗しました", "error");
      return;
    }

    const error = validateSchema(data);
    if (error) {
      showToast(error, "error");
      return;
    }

    replaceAll(data.bookmarks);
    if (data.apiConfig) {
      setApiConfig(data.apiConfig.workerBaseUrl, data.apiConfig.apiToken);
    }
    showToast("インポートしました", "success");
  };
  reader.onerror = () => showToast("ファイルの読み込みに失敗しました", "error");
  reader.readAsText(file);
}

function validateSchema(data) {
  if (!data || typeof data !== "object") return "ymlの形式が不正です";
  if (data.version !== SCHEMA_VERSION) return `未対応のバージョンです（version: ${data.version}）`;
  if (!Array.isArray(data.bookmarks)) return "bookmarksの形式が不正です";
  for (const b of data.bookmarks) {
    if (typeof b.url !== "string" || typeof b.title !== "string") {
      return "ブックマークの必須項目（url/title）が不足しています";
    }
  }
  return null;
}
