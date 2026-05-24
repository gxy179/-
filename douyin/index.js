"use strict";
const axios = require("axios");

const pageSize = 10;
const defaultSearchEndpoint =
  "https://www.douyin.com/aweme/v1/web/general/search/stream/";
const userAgent =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36 Edg/148.0.0.0";

const headers = {
  "user-agent": userAgent,
  accept: "application/json, text/plain, */*",
  "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
  "accept-encoding": "gzip, deflate, br",
  origin: "https://www.douyin.com",
  referer: "https://www.douyin.com/",
};

let cachedCookie = "";
let cachedCookieTime;

function getUserVariables() {
  return (typeof env !== "undefined" && env && env.getUserVariables?.()) || {};
}

function getCookieValue(cookie, key) {
  return cookie
    ?.split(";")
    .map((it) => it.trim())
    .find((it) => it.startsWith(`${key}=`))
    ?.slice(key.length + 1);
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
  return undefined;
}

function getQueryStringParam(url, key, fallback) {
  const value = getQueryParamFromUrl(url, key);
  return value === undefined ? fallback : value;
}

function getQueryNumberParam(url, key, fallback) {
  const value = getQueryParamFromUrl(url, key);
  if (value === undefined) {
    return fallback;
  }
  const numberValue = Number(value);
  return Number.isNaN(numberValue) ? fallback : numberValue;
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
  const userAgent =
    normalized.match(/\s-H\s+\^?"user-agent:\s*([^"]+)"/i)?.[1] ||
    normalized.match(/\s-H\s+'user-agent:\s*([^']+)'/i)?.[1];
  const referer =
    normalized.match(/\s-H\s+\^?"referer:\s*([^"]+)"/i)?.[1] ||
    normalized.match(/\s-H\s+'referer:\s*([^']+)'/i)?.[1];
  const uifidHeader =
    normalized.match(/\s-H\s+\^?"uifid:\s*([^"]+)"/i)?.[1] ||
    normalized.match(/\s-H\s+'uifid:\s*([^']+)'/i)?.[1];
  return {
    url: decodeCurlValue(url),
    endpoint: getSearchEndpointFromUrl(url),
    cookie: decodeCurlValue(cookie),
    userAgent: decodeCurlValue(userAgent),
    referer: decodeCurlValue(referer),
    uifidHeader: decodeCurlValue(uifidHeader),
    msToken: getQueryParamFromUrl(url, "msToken"),
    webid: getQueryParamFromUrl(url, "webid"),
    verifyFp: getQueryParamFromUrl(url, "verifyFp") || getQueryParamFromUrl(url, "fp"),
    uifid: getQueryParamFromUrl(url, "uifid") || decodeCurlValue(uifidHeader),
    aBogus: getQueryParamFromUrl(url, "a_bogus"),
  };
}

function getCookieDiagnostics(cookie) {
  const keys = [
    "sessionid",
    "sessionid_ss",
    "sid_guard",
    "sid_tt",
    "uid_tt",
    "uid_tt_ss",
    "passport_csrf_token",
    "odin_tt",
    "ttwid",
    "s_v_web_id",
    "UIFID",
  ];
  const result = {
    length: cookie?.length ?? 0,
  };
  keys.forEach((key) => {
    result[key] = !!getCookieValue(cookie, key);
    result[`${key}Length`] = getCookieValue(cookie, key)?.length ?? 0;
  });
  return result;
}

function cookieToRecord(cookie) {
  const record = {};
  cookie
    ?.split(";")
    .map((it) => it.trim())
    .filter(Boolean)
    .forEach((it) => {
      const index = it.indexOf("=");
      if (index > 0) {
        record[it.slice(0, index)] = it.slice(index + 1);
      }
    });
  return record;
}

function mergeCookie(...cookies) {
  const record = {};
  cookies.forEach((cookie) => {
    Object.assign(record, cookieToRecord(cookie));
  });
  return Object.keys(record)
    .map((key) => `${key}=${record[key]}`)
    .join("; ");
}

function formatSetCookie(setCookie) {
  if (!setCookie) {
    return "";
  }
  const cookies = Array.isArray(setCookie) ? setCookie : [setCookie];
  return cookies
    .map((it) => it.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

function generateWebid() {
  return `${Date.now()}${Math.floor(Math.random() * 1000000)
    .toString()
    .padStart(6, "0")}`;
}

function logDouyinError(message, detail) {
  console.warn(`[douyin] ${message}`, detail ?? "");
}

function safeStringify(data) {
  try {
    return JSON.stringify(data);
  } catch (e) {
    return String(data);
  }
}

function appendDebugLog(message, detail) {
  try {
    const fs = require("fs");
    const line = `[${new Date().toISOString()}] ${message}\n${safeStringify(detail)}\n\n`;
    fs.appendFileSync("E:\\MusicFree\\douyin-plugin-debug.log", line, "utf8");
  } catch (e) {}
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
  for (let i = 0; i < lines.length; ++i) {
    const line = lines[i].replace(/^data:\s*/, "");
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
  try {
    return JSON.parse(data);
  } catch (e) {
    return {
      rawText: data.slice(0, 800),
    };
  }
}

function uniqMusicList(musicList) {
  const seen = {};
  return musicList.filter((item) => {
    const key = item?.awemeId || item?.id || item?.title;
    if (!key || seen[key]) {
      return false;
    }
    seen[key] = true;
    return true;
  });
}

function createDiagnosticItem(message, detail) {
  return {
    id: `douyin-diagnostic-${Date.now()}`,
    title: `[抖音诊断] ${message}`,
    artist: safeStringify(detail).slice(0, 1600),
    album: "抖音诊断",
    artwork: undefined,
    isDouyinDiagnostic: true,
  };
}

function diagnosticResult(message, detail) {
  logDouyinError(message, detail);
  appendDebugLog(message, detail);
  return {
    isEnd: true,
    data: [
      createDiagnosticItem(message, {
        logFile: "E:\\MusicFree\\douyin-plugin-debug.log",
        summary: detail,
      }),
    ],
    errorMessage: message,
  };
}

async function getGuestCookie() {
  if (cachedCookie && cachedCookieTime && Date.now() - cachedCookieTime.getTime() < 1000 * 60 * 30) {
    return cachedCookie;
  }

  try {
    const res = await axios.get("https://www.douyin.com/", {
      headers,
    });
    cachedCookie = formatSetCookie(res?.headers?.["set-cookie"]);
    cachedCookieTime = new Date();
  } catch (e) {
    logDouyinError("自动获取抖音访客 Cookie 失败，将继续使用用户填写的 Cookie。", e?.message ?? e);
  }

  return cachedCookie;
}

function getDouyinVariables() {
  const userVariables = getUserVariables();
  const curlData = parseCurl(userVariables.curl || "");
  const cookie = mergeCookie(
    cachedCookie,
    curlData.cookie || "",
    userVariables.cookie || "",
    userVariables.cookie1 || "",
    userVariables.cookie2 || "",
    userVariables.cookie3 || "",
    userVariables.cookie4 || ""
  );
  const msToken =
    userVariables.msToken ||
    curlData.msToken ||
    getCookieValue(cookie, "msToken") ||
    getCookieValue(cookie, "mstoken");
  const webid =
    userVariables.webid ||
    userVariables.webId ||
    curlData.webid ||
    getCookieValue(cookie, "webid") ||
    getCookieValue(cookie, "s_v_web_id") ||
    generateWebid();

  return {
    cookie,
    msToken,
    webid,
    verifyFp:
      userVariables.verifyFp ||
      curlData.verifyFp ||
      userVariables.s_v_web_id ||
      getCookieValue(cookie, "s_v_web_id"),
    ttwid: userVariables.ttwid || getCookieValue(cookie, "ttwid"),
    uifid: userVariables.uifid || userVariables.UIFID || curlData.uifid || getCookieValue(cookie, "UIFID"),
    aBogus: userVariables.a_bogus || userVariables.aBogus || curlData.aBogus,
    curlUserAgent: curlData.userAgent,
    curlReferer: curlData.referer,
  };
}

async function prepareDouyinVariables() {
  const userVariables = getUserVariables();
  if (!userVariables.cookie || !userVariables.msToken || !userVariables.webid) {
    await getGuestCookie();
  }
  return getDouyinVariables();
}

function getRequestHeaders(referer = "https://www.douyin.com/", cookie) {
  const vars = getDouyinVariables();
  const nextCookie = cookie ?? vars.cookie;
  const ttwid = getCookieValue(nextCookie, "ttwid");
  const uifid = getCookieValue(nextCookie, "UIFID") || vars.uifid;
  return {
    ...headers,
    ...(vars.curlUserAgent ? { "user-agent": vars.curlUserAgent } : {}),
    referer,
    priority: "u=1, i",
    "sec-ch-ua": '"Chromium";v="148", "Microsoft Edge";v="148", "Not/A)Brand";v="99"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"Windows"',
    "sec-fetch-site": "same-origin",
    "sec-fetch-mode": "cors",
    "sec-fetch-dest": "empty",
    ...(ttwid ? { "x-secsdk-csrf-token": ttwid } : {}),
    ...(uifid ? { uifid } : {}),
    ...(nextCookie ? { cookie: nextCookie } : {}),
  };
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
      return url;
    }
  }
}

function normalizePlayUrl(url) {
  if (!url) {
    return url;
  }
  return url.startsWith("//") ? `https:${url}` : url;
}

function formatMusicItem(aweme) {
  const video = aweme?.video ?? {};
  const author = aweme?.author ?? {};
  const title =
    aweme?.desc ||
    aweme?.item_title ||
    aweme?.share_info?.share_title ||
    aweme?.aweme_id;

  return {
    id: aweme?.aweme_id,
    awemeId: aweme?.aweme_id,
    title,
    artist: author?.nickname || author?.unique_id || "抖音用户",
    artwork: getFirstUrl(video?.cover, video?.origin_cover, video?.dynamic_cover),
    album: "抖音",
    duration: video?.duration ? Math.round(video.duration / 1000) : undefined,
    playAddr: video?.play_addr,
    shareUrl: aweme?.share_url || aweme?.share_info?.share_url,
  };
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

async function searchMusic(keyword, page) {
  const pageVariables = getUserVariables();
  const pageCurl = page === 1 ? pageVariables.curl : pageVariables[`curl${page}`];
  if (page > 1 && !pageCurl) {
    return diagnosticResult(`第 ${page} 页需要填写 curl${page}，否则 a_bogus 会因 offset 改变而校验失败。`, {
      page,
      expectedVariable: `curl${page}`,
      howTo:
        "在浏览器抖音搜索页点击加载更多或滚动触发下一页，Network 里复制 offset 对应的 general/search/stream 请求为 cURL，填入对应变量。",
    });
  }

  const pageCurlData = parseCurl(pageCurl || "");
  let { cookie, msToken, webid, verifyFp, uifid, aBogus, curlReferer } =
    await prepareDouyinVariables();
  cookie = mergeCookie(cookie, pageCurlData.cookie || "");
  msToken = pageCurlData.msToken || msToken;
  webid = pageCurlData.webid || webid;
  verifyFp = pageCurlData.verifyFp || verifyFp;
  uifid = pageCurlData.uifid || uifid;
  aBogus = pageCurlData.aBogus || aBogus;
  curlReferer = pageCurlData.referer || curlReferer;

  if (!cookie || !msToken || !webid) {
    const errorMessage =
      "缺少抖音 Cookie/msToken/webid，请在插件自定义变量中填写浏览器抖音网页版参数。";
    return diagnosticResult(errorMessage, {
      hasCookie: !!cookie,
      hasMsToken: !!msToken,
      hasWebid: !!webid,
    });
  }

  try {
    const signedOffset = getQueryParamFromUrl(pageCurlData.url, "offset");
    const signedCount = getQueryParamFromUrl(pageCurlData.url, "count");
    const searchEndpoint = pageCurlData.endpoint || defaultSearchEndpoint;
    const offset = signedOffset !== undefined ? Number(signedOffset) || 0 : Math.max(page - 1, 0) * pageSize;
    const referer =
      curlReferer ||
      `https://www.douyin.com/jingxuan/search/${encodeURIComponent(
        keyword
      )}?enter_from=discover&source=search_history`;
    const params = {
      device_platform: "webapp",
      aid: 6383,
      channel: "channel_pc_web",
      search_channel: "aweme_general",
      enable_history: 1,
      keyword,
      search_source: getQueryStringParam(pageCurlData.url, "search_source", "search_history"),
      query_correct_type: 1,
      is_filter_search: 0,
      disable_rs: 0,
      from_group_id: "",
      offset,
      count: signedCount !== undefined ? Number(signedCount) || pageSize : pageSize,
      need_filter_settings: getQueryNumberParam(pageCurlData.url, "need_filter_settings", 1),
      list_type: "single",
      ...(getQueryParamFromUrl(pageCurlData.url, "search_id") ? { search_id: getQueryParamFromUrl(pageCurlData.url, "search_id") } : {}),
      update_version_code: getQueryNumberParam(pageCurlData.url, "update_version_code", 0),
      pc_client_type: 1,
      pc_libra_divert: "Windows",
      pc_search_top_1_params: JSON.stringify({
        enable_ai_search_top_1: 1,
      }),
      version_code: 190600,
      version_name: "19.6.0",
      cookie_enabled: true,
      screen_width: 2560,
      screen_height: 1440,
      browser_language: "zh-CN",
      browser_platform: "Win32",
      browser_name: "Edge",
      browser_version: "148.0.0.0",
      browser_online: true,
      engine_name: "Blink",
      engine_version: "148.0.0.0",
      os_name: "Windows",
      os_version: "10",
      cpu_core_num: 16,
      device_memory: 32,
      platform: "PC",
      downlink: 10,
      effective_type: "4g",
      round_trip_time: 50,
      support_dash: 1,
      support_h265: 0,
      ...(uifid ? { uifid } : {}),
      webid,
      msToken,
      ...(verifyFp ? { verifyFp, fp: verifyFp } : {}),
      ...(aBogus ? { a_bogus: aBogus } : {}),
    };

    const requestDebug = {
      endpoint: searchEndpoint,
      endpointType: searchEndpoint.includes("/single/") ? "single" : "stream",
      keyword,
      page,
      offset,
      count: pageSize,
      signedCount,
      hasCookie: !!cookie,
      cookieLength: cookie?.length ?? 0,
      cookieFields: getCookieDiagnostics(cookie),
      hasMsToken: !!msToken,
      msTokenLength: msToken?.length ?? 0,
      webid,
      hasVerifyFp: !!verifyFp,
      hasUifid: !!uifid,
      uifidLength: uifid?.length ?? 0,
      hasABogus: !!aBogus,
      aBogusLength: aBogus?.length ?? 0,
    };

    const rawRes = (
      await axios.get(searchEndpoint, {
        headers: getRequestHeaders(referer, cookie),
        params,
      })
    ).data;
    const res = parseStreamResponse(rawRes);

    if (res?.status_code && res.status_code !== 0) {
      const errorMessage =
        res?.status_msg ||
        `抖音搜索接口返回异常状态 ${res.status_code}，可能需要更新 Cookie/msToken/webid 或 a_bogus 签名。`;
      return diagnosticResult(errorMessage, {
        request: requestDebug,
        response: res,
      });
    }

    const data = res?.data ?? [];
    const musicList = uniqMusicList(
      data
        .map(pickAweme)
        .filter((it) => it?.aweme_id && it?.video)
        .map(formatMusicItem)
    );

    if (!musicList.length) {
      return diagnosticResult(
        "搜索接口成功返回，但没有解析到视频数据。",
        {
          request: requestDebug,
          responseSummary: {
            status_code: res?.status_code,
            status_msg: res?.status_msg,
            path: res?.path,
            cursor: res?.cursor,
            has_more: res?.has_more,
            search_nil_info: res?.search_nil_info,
            rawDataLength: data.length,
            dataItemKeys: data?.[0] ? Object.keys(data[0]) : [],
            rawText: res?.rawText,
          },
          hint:
            "如果 search_nil_info 仍是 params_check，请对照浏览器 cURL 更新参数；如果 dataItemKeys 有值，说明需要补 pickAweme 解析。",
        }
      );
    }

    logDouyinError("搜索成功", {
      cursor: res?.cursor,
      hasMore: res?.has_more,
      rawDataLength: data.length,
      musicListLength: musicList.length,
    });

    return {
      isEnd: !res?.has_more,
      data: musicList,
    };
  } catch (e) {
    const errorMessage =
      e?.response?.data?.status_msg ||
      e?.message ||
      "抖音搜索请求失败，可能需要更新 Cookie/msToken/webid 或 a_bogus 签名。";
    return diagnosticResult(errorMessage, {
      responseStatus: e?.response?.status,
      responseData: e?.response?.data,
      message: e?.message,
    });
  }
}

async function getAwemeDetail(awemeId) {
  const { cookie, msToken, webid, verifyFp, aBogus } = await prepareDouyinVariables();
  const res = (
    await axios.get("https://www.douyin.com/aweme/v1/web/aweme/detail/", {
      headers: getRequestHeaders("https://www.douyin.com/", cookie),
      params: {
        device_platform: "webapp",
        aid: 6383,
        channel: "channel_pc_web",
        pc_client_type: 1,
        version_code: 190600,
        version_name: "19.6.0",
        cookie_enabled: true,
        browser_language: "zh-CN",
        browser_platform: "Win32",
        browser_name: "Chrome",
        browser_version: "128.0.0.0",
        browser_online: true,
        engine_name: "Blink",
        engine_version: "128.0.0.0",
        os_name: "Windows",
        os_version: "10",
        platform: "PC",
        aweme_id: awemeId,
        webid,
        msToken,
        ...(verifyFp ? { verifyFp, fp: verifyFp } : {}),
        ...(aBogus ? { a_bogus: aBogus } : {}),
      },
    })
  ).data;
  return res?.aweme_detail;
}

async function resolveDouyinUrl(urlLike) {
  const matchedUrl = urlLike.match(/https?:\/\/[^\s]+/)?.[0] ?? urlLike;
  try {
    const res = await axios.get(matchedUrl, {
      headers: getRequestHeaders(),
      maxRedirects: 0,
      validateStatus: (status) => status >= 200 && status < 400,
    });
    return res.headers?.location || matchedUrl;
  } catch (e) {
    return e?.response?.headers?.location || matchedUrl;
  }
}

async function extractAwemeId(urlLike) {
  if (!urlLike) {
    return;
  }
  const directId = urlLike.match(/^\s*(\d{10,})\s*$/)?.[1];
  if (directId) {
    return directId;
  }

  const resolvedUrl = await resolveDouyinUrl(urlLike);
  return (
    resolvedUrl.match(/\/video\/(\d{10,})/)?.[1] ||
    resolvedUrl.match(/[?&]modal_id=(\d{10,})/)?.[1] ||
    resolvedUrl.match(/[?&]aweme_id=(\d{10,})/)?.[1]
  );
}

async function importMusicItem(urlLike) {
  try {
    const awemeId = await extractAwemeId(urlLike);
    if (!awemeId) {
      return;
    }
    const aweme = await getAwemeDetail(awemeId);
    if (!aweme?.aweme_id) {
      return;
    }
    return formatMusicItem(aweme);
  } catch (e) {
    logDouyinError("导入抖音视频失败", e?.message ?? e);
  }
}

async function getMediaSource(musicItem, quality) {
  if (musicItem?.isDouyinDiagnostic) {
    return null;
  }

  let playAddr = musicItem?.playAddr;
  const awemeId = musicItem?.awemeId || musicItem?.id;

  if (!playAddr && awemeId) {
    try {
      const aweme = await getAwemeDetail(awemeId);
      playAddr = aweme?.video?.play_addr;
    } catch (e) {
      logDouyinError("获取抖音视频详情失败", e?.message ?? e);
    }
  }

  const url = normalizePlayUrl(getUrlList(playAddr)[0]);
  if (!url) {
    return null;
  }

  return {
    url,
    headers: {
      referer: "https://www.douyin.com/",
      "user-agent": userAgent,
    },
  };
}

module.exports = {
  platform: "抖音",
  appVersion: ">=0.0",
  version: "0.0.13",
  author: "Codex",
  srcUrl:
    "https://gitee.com/maotoumao/MusicFreePlugins/raw/v0.1/dist/douyin/index.js",
  cacheControl: "no-cache",
  userVariables: [
    {
      key: "cookie",
      name: "抖音网页版 Cookie",
    },
    {
      key: "curl",
      name: "浏览器 Copy as cURL 整段",
    },
    {
      key: "curl2",
      name: "第 2 页 Copy as cURL",
    },
    {
      key: "curl3",
      name: "第 3 页 Copy as cURL",
    },
    {
      key: "curl4",
      name: "第 4 页 Copy as cURL",
    },
    {
      key: "curl5",
      name: "第 5 页 Copy as cURL",
    },
    {
      key: "curl6",
      name: "第 6 页 Copy as cURL",
    },
    {
      key: "curl7",
      name: "第 7 页 Copy as cURL",
    },
    {
      key: "curl8",
      name: "第 8 页 Copy as cURL",
    },
    {
      key: "curl9",
      name: "第 9 页 Copy as cURL",
    },
    {
      key: "curl10",
      name: "第 10 页 Copy as cURL",
    },
    {
      key: "curl11",
      name: "第 11 页 Copy as cURL",
    },
    {
      key: "curl12",
      name: "第 12 页 Copy as cURL",
    },
    {
      key: "curl13",
      name: "第 13 页 Copy as cURL",
    },
    {
      key: "curl14",
      name: "第 14 页 Copy as cURL",
    },
    {
      key: "curl15",
      name: "第 15 页 Copy as cURL",
    },
    {
      key: "curl16",
      name: "第 16 页 Copy as cURL",
    },
    {
      key: "curl17",
      name: "第 17 页 Copy as cURL",
    },
    {
      key: "curl18",
      name: "第 18 页 Copy as cURL",
    },
    {
      key: "curl19",
      name: "第 19 页 Copy as cURL",
    },
    {
      key: "curl20",
      name: "第 20 页 Copy as cURL",
    },
    {
      key: "cookie1",
      name: "Cookie 分段 1",
    },
    {
      key: "cookie2",
      name: "Cookie 分段 2",
    },
    {
      key: "cookie3",
      name: "Cookie 分段 3",
    },
    {
      key: "cookie4",
      name: "Cookie 分段 4",
    },
    {
      key: "msToken",
      name: "msToken",
    },
    {
      key: "webid",
      name: "webid",
    },
    {
      key: "verifyFp",
      name: "verifyFp / s_v_web_id",
    },
    {
      key: "uifid",
      name: "UIFID / uifid",
    },
    {
      key: "a_bogus",
      name: "a_bogus（可选）",
    },
    {
      key: "debug",
      name: "debug（保留字段，搜索失败会显示诊断结果）",
    },
  ],
  supportedSearchType: ["music"],
  async search(query, page, type) {
    if (type === "music") {
      return await searchMusic(query, page);
    }
  },
  getMediaSource,
  importMusicItem,
};
