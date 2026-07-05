import { getApiConfig } from "./state.js";

export class SiteInfoError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = "SiteInfoError";
    this.code = code;
  }
}

export async function fetchSiteInfo(url) {
  const { workerBaseUrl, apiToken } = getApiConfig();
  if (!workerBaseUrl || !apiToken) {
    throw new SiteInfoError("NOT_CONFIGURED", "Worker接続設定が未入力です");
  }

  const endpoint = `${workerBaseUrl}/api/fetch-meta?url=${encodeURIComponent(url)}`;

  let response;
  try {
    response = await fetch(endpoint, {
      headers: { Authorization: `Bearer ${apiToken}` },
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    if (err.name === "TimeoutError" || err.name === "AbortError") {
      throw new SiteInfoError("TIMEOUT", "サイト情報の取得がタイムアウトしました");
    }
    throw new SiteInfoError("NETWORK_ERROR", "Workerへの接続に失敗しました。設定内容を確認してください");
  }

  if (response.status === 401) {
    throw new SiteInfoError("UNAUTHORIZED", "Worker接続設定（ベースURL/トークン）を確認してください");
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    // ignore parse failure, handled below via !response.ok
  }

  if (!response.ok) {
    const code = (data && data.error) || "FETCH_FAILED";
    throw new SiteInfoError(code, describeError(code));
  }

  return data;
}

function describeError(code) {
  switch (code) {
    case "BLOCKED_HOST":
      return "このURLは取得できません（内部/プライベートアドレス宛のため拒否されました）";
    case "TIMEOUT":
      return "サイト情報の取得がタイムアウトしました";
    case "INVALID_URL":
      return "URLの形式が不正です";
    default:
      return "サイト情報の取得に失敗しました";
  }
}
