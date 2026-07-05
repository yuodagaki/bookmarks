// SSRF対策: ホスト名リテラルによるベストエフォートのブロックリスト。
// DNSリバインディングなど、名前解決後にプライベートIPへ向かうケースは検知できない点に注意。
const BLOCKED_HOSTNAME_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\./,
  /^::1$/,
  /^fc[0-9a-f]{2}:/i,
  /^fd[0-9a-f]{2}:/i,
  /^fe80:/i,
];

function corsHeaders(env) {
  return {
    "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN || "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
  };
}

function jsonResponse(data, status, env) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(env),
    },
  });
}

function isBlockedHostname(hostname) {
  const bare = hostname.replace(/^\[|\]$/g, "");
  return BLOCKED_HOSTNAME_PATTERNS.some((pattern) => pattern.test(bare));
}

function truncate(text, max) {
  if (!text) return "";
  const trimmed = text.trim();
  const chars = Array.from(trimmed);
  if (chars.length <= max) return trimmed;
  return chars.slice(0, max - 1).join("") + "…";
}

function toAbsoluteUrl(maybeRelative, baseUrl) {
  if (!maybeRelative) return null;
  try {
    return new URL(maybeRelative, baseUrl).toString();
  } catch {
    return null;
  }
}

class MetaCollector {
  constructor() {
    this.ogTitle = "";
    this.titleTagText = "";
    this.ogDescription = "";
    this.metaDescription = "";
    this.ogImage = "";
    this.iconHref = "";
  }
}

function buildRewriter(collector) {
  return new HTMLRewriter()
    .on("title", {
      text(text) {
        collector.titleTagText += text.text;
      },
    })
    .on('meta[property="og:title"]', {
      element(element) {
        collector.ogTitle = element.getAttribute("content") || collector.ogTitle;
      },
    })
    .on('meta[property="og:description"]', {
      element(element) {
        collector.ogDescription = element.getAttribute("content") || collector.ogDescription;
      },
    })
    .on('meta[name="description"]', {
      element(element) {
        collector.metaDescription = element.getAttribute("content") || collector.metaDescription;
      },
    })
    .on('meta[property="og:image"]', {
      element(element) {
        collector.ogImage = element.getAttribute("content") || collector.ogImage;
      },
    })
    .on('link[rel="icon"], link[rel="shortcut icon"]', {
      element(element) {
        collector.iconHref = element.getAttribute("href") || collector.iconHref;
      },
    });
}

async function handleFetchMeta(request, env) {
  const authHeader = request.headers.get("Authorization") || "";
  const expected = `Bearer ${env.API_TOKEN}`;
  if (!env.API_TOKEN || authHeader !== expected) {
    return jsonResponse({ error: "UNAUTHORIZED" }, 401, env);
  }

  const { searchParams } = new URL(request.url);
  const targetUrlRaw = searchParams.get("url");
  if (!targetUrlRaw) {
    return jsonResponse({ error: "INVALID_URL" }, 400, env);
  }

  let targetUrl;
  try {
    targetUrl = new URL(targetUrlRaw);
  } catch {
    return jsonResponse({ error: "INVALID_URL" }, 400, env);
  }

  if (!["http:", "https:"].includes(targetUrl.protocol)) {
    return jsonResponse({ error: "INVALID_URL" }, 400, env);
  }

  if (isBlockedHostname(targetUrl.hostname)) {
    return jsonResponse({ error: "BLOCKED_HOST" }, 400, env);
  }

  let response;
  try {
    response = await fetch(targetUrl.toString(), {
      redirect: "follow",
      signal: AbortSignal.timeout(5000),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; BookmarksMetaBot/1.0)" },
    });
  } catch (err) {
    if (err.name === "TimeoutError" || err.name === "AbortError") {
      return jsonResponse({ error: "TIMEOUT" }, 504, env);
    }
    return jsonResponse({ error: "FETCH_FAILED" }, 502, env);
  }

  const contentType = response.headers.get("Content-Type") || "";
  if (!contentType.includes("text/html")) {
    return jsonResponse({ error: "FETCH_FAILED" }, 502, env);
  }

  const collector = new MetaCollector();
  const rewriter = buildRewriter(collector);
  await rewriter.transform(response).text();

  const finalUrl = response.url || targetUrl.toString();
  const title = collector.ogTitle || collector.titleTagText.trim() || "";
  const descriptionSource = collector.ogDescription || collector.metaDescription || "";
  const description = truncate(descriptionSource, 200);

  const ogImageAbsolute = toAbsoluteUrl(collector.ogImage, finalUrl);
  const iconAbsolute =
    toAbsoluteUrl(collector.iconHref, finalUrl) || toAbsoluteUrl("/favicon.ico", finalUrl);

  let thumbnail = null;
  let thumbnailType = "none";
  if (ogImageAbsolute) {
    thumbnail = ogImageAbsolute;
    thumbnailType = "og_image";
  } else if (iconAbsolute) {
    thumbnail = iconAbsolute;
    thumbnailType = "favicon";
  }

  return jsonResponse(
    {
      title,
      description,
      thumbnail,
      thumbnailType,
      faviconUrl: iconAbsolute,
    },
    200,
    env
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders(env) });
    }

    if (url.pathname === "/api/fetch-meta" && request.method === "GET") {
      return handleFetchMeta(request, env);
    }

    return jsonResponse({ error: "NOT_FOUND" }, 404, env);
  },
};
