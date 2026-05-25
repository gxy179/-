"use strict";
const axios = require("axios");

function getUserVariables() {
  return (typeof env !== "undefined" && env && env.getUserVariables?.()) || {};
}

function trimSlash(url) {
  return (url || "").replace(/\/+$/, "");
}

function diagnosticResult(message, detail) {
  return {
    isEnd: true,
    data: [
      {
        id: `douyin-proxy-diagnostic-${Date.now()}`,
        title: `[抖音代理诊断] ${message}`,
        artist: detail ? JSON.stringify(detail).slice(0, 1500) : "抖音代理",
        album: "抖音代理",
        isDouyinProxyDiagnostic: true,
      },
    ],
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

function normalizePlayUrl(url) {
  if (!url) {
    return url;
  }
  return url.startsWith("//") ? `https:${url}` : url;
}

function getProxyConfig() {
  const userVariables = getUserVariables();
  return {
    proxyUrl: trimSlash(userVariables.proxyUrl || userVariables.url || ""),
    token: userVariables.token || "",
  };
}

function getAuthHeaders(token) {
  return token
    ? {
        authorization: `Bearer ${token}`,
      }
    : {};
}

async function searchMusic(query, page) {
  const { proxyUrl, token } = getProxyConfig();
  if (!proxyUrl) {
    return diagnosticResult("缺少 proxyUrl，请填写你的抖音代理服务地址。");
  }

  try {
    const res = (
      await axios.get(`${proxyUrl}/search`, {
        headers: getAuthHeaders(token),
        params: {
          keyword: query,
          page,
          token,
        },
      })
    ).data;

    if (Array.isArray(res)) {
      return {
        isEnd: false,
        data: res,
      };
    }

    if (res?.error || res?.errorMessage) {
      return diagnosticResult(res.errorMessage || res.error, res);
    }

    return {
      isEnd: !!res?.isEnd,
      data: res?.data ?? [],
    };
  } catch (e) {
    return diagnosticResult("代理搜索请求失败", {
      message: e?.message,
      status: e?.response?.status,
      data: e?.response?.data,
    });
  }
}

async function getMediaSource(musicItem) {
  if (musicItem?.isDouyinProxyDiagnostic) {
    return null;
  }

  const directUrl = normalizePlayUrl(getUrlList(musicItem?.playAddr)[0]);
  if (directUrl) {
    return {
      url: directUrl,
      headers: {
        referer: "https://www.douyin.com/",
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36 Edg/148.0.0.0",
      },
    };
  }

  const { proxyUrl, token } = getProxyConfig();
  const id = musicItem?.awemeId || musicItem?.id;
  if (!proxyUrl || !id) {
    return null;
  }

  try {
    const res = (
      await axios.get(`${proxyUrl}/media`, {
        headers: getAuthHeaders(token),
        params: {
          id,
          token,
        },
      })
    ).data;
    if (!res?.url) {
      return null;
    }
    return res;
  } catch (e) {
    return null;
  }
}

async function importMusicItem(urlLike) {
  const { proxyUrl, token } = getProxyConfig();
  if (!proxyUrl || !urlLike) {
    return;
  }

  try {
    const res = (
      await axios.get(`${proxyUrl}/import`, {
        headers: getAuthHeaders(token),
        params: {
          url: urlLike,
          token,
        },
      })
    ).data;
    return res?.data ?? res;
  } catch (e) {}
}

module.exports = {
  platform: "抖音-通用",
  appVersion: ">=0.0",
  version: "0.0.1",
  author: "Codex",
  srcUrl:
    "https://raw.githubusercontent.com/gxy179/musicfree-douyin-plugin/main/douyin-proxy/index.js",
  cacheControl: "no-cache",
  userVariables: [
    {
      key: "proxyUrl",
      name: "代理服务地址",
    },
    {
      key: "token",
      name: "访问令牌（可选）",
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
