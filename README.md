# MusicFree 抖音音源插件

这是一个用于 [MusicFree](https://github.com/maotoumao/MusicFree) 的抖音音源插件。

插件通过复制抖音网页版 Network 请求里的 `Copy as cURL` 参数，在 MusicFree 中搜索抖音公开视频，并将视频播放地址作为音频源播放。

## 插件地址

电脑端或能完整填写 cURL/Cookie 的环境，继续使用原插件：

```text
https://raw.githubusercontent.com/gxy179/musicfree-douyin-plugin/main/douyin/index.js
```

手机端推荐使用代理版插件：

```text
https://raw.githubusercontent.com/gxy179/musicfree-douyin-plugin/main/douyin-proxy/index.js
```

## 使用说明

1. 在电脑浏览器打开抖音网页版并登录。
2. 搜索要播放的关键词。
3. 打开开发者工具，进入 Network / 网络。
4. 复制搜索接口请求的 `Copy as cURL`。
5. 在 MusicFree 插件变量中填写：
   - `curl`：第一页请求
   - `curl2`：第二页请求
   - `curl3` 及以后：继续加载更多时的请求

## 注意事项

- 每一页都必须使用浏览器真实产生的 cURL，不要手动修改 `offset` 或 `a_bogus`。
- 抖音接口有风控和签名校验，Cookie、`msToken`、`a_bogus` 过期后需要重新复制。
- 本插件只处理公开可访问的视频内容，不绕过登录、私密、付费或受限制内容。

## 手机代理版

如果手机版 MusicFree 读取超长 Cookie 不完整，使用代理版：

1. 在电脑运行 `douyin-proxy-api/server.js`。
2. 用 Cloudflare Tunnel 暴露本地服务。
3. 手机安装 `douyin-proxy/index.js`。
4. 在插件变量里填写 `proxyUrl`。

详细说明见：

```text
douyin-proxy-api/README.md
```

## 当前版本

```text
原插件：0.0.14
代理插件：0.0.1
```
