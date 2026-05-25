"use strict";

const fs = require("fs");
const http = require("http");
const https = require("https");
const path = require("path");
const zlib = require("zlib");

const PORT = Number(process.env.PORT || 8787);
const userAgent =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36 Edg/148.0.0.0";
const defaultSearchEndpoint =
  "https://www.douyin.com/aweme/v1/web/general/search/stream/";

const recentItems = new Map();

function loadDotEnv() {
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) {
    return;
  }
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }
    const index = trimmed.indexOf("=");
    if (index <= 0) {
      continue;
    }
    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();
    value = value.replace(/^["']|["']$/g, "");
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

loadDotEnv();

function json(res, statusCode, body) {
  const text = JSON.stringify(body);
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
    "cache-control": "no-cache",
  });
  res.end(text);
}

function normalizeCurlText(curl) {
  return (curl || "")
    .replace(/\^\r?\n/g, " ")
    .replace(/\\\r?\n/g, " ")
    .replace(/\s+/g, " ");
}

function decodeCurlValue(value) {
  return (value || "")
    .replace(/^\s*["']|["']\s*$/g, "")
    .replace(/\^"/g, '"')
    .replace(/\^\^/g, "^")
    .replace(/\^&/g, "&")
    .replace(/%\^/g, "%")
    .replace(/\^/g, "");
}

function getQueryParamFromUrl(url, key) {
  const decodedUrl = decodeCurlValue(url);
  const query = decodedUrl.split("?")[1]?.split("#")[0] || "";
  const pairs = query.split("&");
  for (const pair of pairs) {
    const index = pair.indexOf("=");
    const currentKey = index >= 0 ? pair.slice(0, index) : pair;
    if (currentKey === key) {
      const value = index >= 0 ? pair.slice(index + 1) : "";
      try {
        return decodeURIComponent(value);
      } catch (e) {
        return value;
      }
    }
  }
}

function getSearchEndpointFromUrl(url) {
  const decodedUrl = decodeCurlValue(url);
  const endpoint = decodedUrl.split("?")[0];
  if (/\/aweme\/v1\/web\/general\/search\/(stream|single)\/?$/i.test(endpoint)) {
    return endpoint.endsWith("/") ? endpoint : `${endpoint}/`;
  }
}

function queryRecordFromUrl(url) {
  const decodedUrl = decodeCurlValue(url);
  const query = decodedUrl.split("?")[1]?.split("#")[0] || "";
  const record = {};
  query.split("&").forEach((pair) => {
    if (!pair) {
      return;
    }
    const index = pair.indexOf("=");
    const key = index >= 0 ? pair.slice(0, index) : pair;
    const value = index >= 0 ? pair.slice(index + 1) : "";
    try {
      record[key] = decodeURIComponent(value);
    } catch (e) {
      record[key] = value;
    }
  });
  return record;
}

function parseCurl(curl) {
  const normalized = normalizeCurlText(curl);
  if (!normalized) {
    return {};
  }

  const url =
    normalized.match(/curl\s+\^?"([^"]+)"/i)?.[1] ||
    normalized.match(/curl\s+'([^']+)'/i)?.[1] ||
    normalized.match(/curl\s+([^\s]+)/i)?.[1];
  const cookie =
    normalized.match(/\s-b\s+\^?"([^"]+)"/i)?.[1] ||
    normalized.match(/\s-b\s+'([^']+)'/i)?.[1] ||
    normalized.match(/\s-H\s+\^?"cookie:\s*([^"]+)"/i)?.[1] ||
    normalized.match(/\s-H\s+'cookie:\s*([^']+)'/i)?.[1];
  const referer =
    normalized.match(/\s-H\s+\^?"referer:\s*([^"]+)"/i)?.[1] ||
    normalized.match(/\s-H\s+'referer:\s*([^']+)'/i)?.[1];
  const curlUserAgent =
    normalized.match(/\s-H\s+\^?"user-agent:\s*([^"]+)"/i)?.[1] ||
    normalized.match(/\s-H\s+'user-agent:\s*([^']+)'/i)?.[1];
  const uifidHeader =
    normalized.match(/\s-H\s+\^?"uifid:\s*([^"]+)"/i)?.[1] ||
    normalized.match(/\s-H\s+'uifid:\s*([^']+)'/i)?.[1];

  return {
    url: decodeCurlValue(url),
    endpoint: getSearchEndpointFromUrl(url),
    params: queryRecordFromUrl(url),
    cookie: decodeCurlValue(cookie),
    referer: decodeCurlValue(referer),
    userAgent: decodeCurlValue(curlUserAgent),
    uifid: getQueryParamFromUrl(url, "uifid") || decodeCurlValue(uifidHeader),
  };
}

function getCurlForPage(page) {
  const normalizedPage = Math.max(Number(page) || 1, 1);
  const filePath = path.join(__dirname, "curls", `page${normalizedPage}.txt`);
  if (fs.existsSync(filePath)) {
    return fs.readFileSync(filePath, "utf8");
  }
  return process.env[`DOUYIN_CURL_${normalizedPage}`] || "";
}

function getCookieValue(cookie, key) {
  return cookie
    ?.split(";")
    .map((it) => it.trim())
    .find((it) => it.startsWith(`${key}=`))
    ?.slice(key.length + 1);
}

function getUrlList(urlLike) {
  if (!urlLike) {
    return [];
  }
  if (Array.isArray(urlLike)) {
    return urlLike.filter(Boolean);
  }
  if (typeof urlLike === "string") {
    return [urlLike];
  }
  return urlLike.url_list?.filter(Boolean) ?? [];
}

function getFirstUrl(...candidates) {
  for (const candidate of candidates) {
    const url = getUrlList(candidate)[0];
    if (url) {
      return url.startsWith("//") ? `https:${url}` : url;
    }
  }
}

function pickAweme(item) {
  if (!item) {
    return;
  }
  if (item.aweme_info) {
    return item.aweme_info;
  }
  if (item.aweme_infos?.[0]) {
    return item.aweme_infos[0];
  }
  if (item.aweme_id && item.video) {
    return item;
  }
}

function formatMusicItem(aweme) {
  const video = aweme?.video ?? {};
  const author = aweme?.author ?? {};
  const item = {
    id: aweme?.aweme_id,
    awemeId: aweme?.aweme_id,
    title:
      aweme?.desc ||
      aweme?.item_title ||
      aweme?.share_info?.share_title ||
      aweme?.aweme_id,
    artist: author?.nickname || author?.unique_id || "抖音用户",
    artwork: getFirstUrl(video?.cover, video?.origin_cover, video?.dynamic_cover),
    album: "抖音",
    duration: video?.duration ? Math.round(video.duration / 1000) : undefined,
    playAddr: video?.play_addr,
    shareUrl: aweme?.share_url || aweme?.share_info?.share_url,
  };
  if (item.id) {
    recentItems.set(item.id, item);
  }
  return item;
}

function parseStreamResponse(data) {
  if (typeof data !== "string") {
    return data;
  }
  const lines = data
    .split(/\r?\n/)
    .map((it) => it.trim())
    .filter(Boolean);
  const merged = {
    data: [],
  };
  const mergedData = [];
  let hasParsedChunk = false;
  for (const lineText of lines) {
    const line = lineText.replace(/^data:\s*/, "");
    try {
      const parsed = JSON.parse(line);
      if (parsed?.data || parsed?.status_code !== undefined || parsed?.search_nil_info) {
        hasParsedChunk = true;
        if (Array.isArray(parsed.data)) {
          mergedData.push(...parsed.data);
        }
        Object.assign(merged, parsed, {
          data: mergedData,
        });
      }
    } catch (e) {}
  }
  if (hasParsedChunk) {
    return merged;
  }
  return JSON.parse(data);
}

function requestText(url, headers) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        const buffer = Buffer.concat(chunks);
        const encoding = String(res.headers["content-encoding"] || "").toLowerCase();
        const done = (err, decoded) => {
          if (err) {
            reject(err);
            return;
          }
          const text = decoded.toString("utf8");
          if (res.statusCode < 200 || res.statusCode >= 300) {
            reject(new Error(`HTTP ${res.statusCode}: ${text.slice(0, 300)}`));
            return;
          }
          resolve(text);
        };
        if (encoding.includes("br")) {
          zlib.brotliDecompress(buffer, done);
        } else if (encoding.includes("gzip")) {
          zlib.gunzip(buffer, done);
        } else if (encoding.includes("deflate")) {
          zlib.inflate(buffer, done);
        } else {
          done(null, buffer);
        }
      });
    });
    req.on("error", reject);
    req.setTimeout(20000, () => {
      req.destroy(new Error("request timeout"));
    });
  });
}

async function searchDouyin(keyword, page) {
  const curl = getCurlForPage(page);
  if (!curl) {
    return {
      isEnd: true,
      data: [],
      errorMessage: `缺少 curls/page${page}.txt 或 DOUYIN_CURL_${page}`,
    };
  }

  const curlData = parseCurl(curl);
  const endpoint = curlData.endpoint || defaultSearchEndpoint;
  const params = {
    ...curlData.params,
    keyword,
  };
  const requestUrl = `${endpoint}?${new URLSearchParams(params).toString()}`;
  const cookie = curlData.cookie || process.env.DOUYIN_COOKIE || "";
  const uifid = curlData.uifid || getCookieValue(cookie, "UIFID");
  const headers = {
    accept: "application/json, text/plain, */*",
    "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
    origin: "https://www.douyin.com",
    referer:
      curlData.referer ||
      `https://www.douyin.com/jingxuan/search/${encodeURIComponent(keyword)}`,
    "user-agent": curlData.userAgent || userAgent,
    "sec-fetch-site": "same-origin",
    "sec-fetch-mode": "cors",
    "sec-fetch-dest": "empty",
    ...(uifid ? { uifid } : {}),
    ...(cookie ? { cookie } : {}),
  };

  const rawText = await requestText(requestUrl, headers);
  const data = parseStreamResponse(rawText);

  if (data?.status_code && data.status_code !== 0) {
    return {
      isEnd: true,
      data: [],
      errorMessage: data.status_msg || `抖音接口状态异常 ${data.status_code}`,
      response: {
        status_code: data.status_code,
        status_msg: data.status_msg,
        result_status: data.result_status,
        search_nil_info: data.search_nil_info,
      },
    };
  }

  const rawItems = data?.data ?? [];
  const musicList = rawItems
    .map(pickAweme)
    .filter((it) => it?.aweme_id && it?.video)
    .map(formatMusicItem);

  return {
    isEnd: !data?.has_more,
    data: musicList,
    debug: {
      endpoint,
      page,
      offset: params.offset,
      rawDataLength: rawItems.length,
      parsedLength: musicList.length,
      has_more: data?.has_more,
      cursor: data?.cursor,
    },
  };
}

function checkAuth(reqUrl, req) {
  const token = process.env.PROXY_TOKEN || "";
  if (!token) {
    return true;
  }
  const queryToken = reqUrl.searchParams.get("token");
  const headerToken = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  return queryToken === token || headerToken === token;
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET,OPTIONS",
      "access-control-allow-headers": "authorization,content-type",
    });
    res.end();
    return;
  }

  if (!checkAuth(reqUrl, req)) {
    json(res, 401, {
      errorMessage: "代理 token 不正确",
    });
    return;
  }

  try {
    if (reqUrl.pathname === "/health") {
      json(res, 200, {
        ok: true,
        version: "0.0.1",
        curlPages: [1, 2, 3, 4, 5].filter((page) => !!getCurlForPage(page)),
      });
      return;
    }

    if (reqUrl.pathname === "/search") {
      const keyword = reqUrl.searchParams.get("keyword") || "";
      const page = Number(reqUrl.searchParams.get("page") || 1);
      if (!keyword) {
        json(res, 400, {
          errorMessage: "缺少 keyword",
        });
        return;
      }
      json(res, 200, await searchDouyin(keyword, page));
      return;
    }

    if (reqUrl.pathname === "/media") {
      const id = reqUrl.searchParams.get("id") || "";
      const item = recentItems.get(id);
      const url = getFirstUrl(item?.playAddr);
      if (!url) {
        json(res, 404, {
          errorMessage: "未找到播放地址，请先通过 /search 搜索该条目",
        });
        return;
      }
      json(res, 200, {
        url,
        headers: {
          referer: "https://www.douyin.com/",
          "user-agent": userAgent,
        },
      });
      return;
    }

    if (reqUrl.pathname === "/import") {
      json(res, 501, {
        errorMessage: "当前代理示例暂未实现导入单条视频，请先使用搜索。",
      });
      return;
    }

    json(res, 404, {
      errorMessage: "接口不存在",
    });
  } catch (e) {
    json(res, 500, {
      errorMessage: e?.message || String(e),
    });
  }
});

server.listen(PORT, () => {
  console.log(`Douyin proxy API listening on http://127.0.0.1:${PORT}`);
});
