# 抖音代理 API

这是给手机 MusicFree 使用的本地代理服务。手机端只填写 `proxyUrl`，长 Cookie 和 cURL 保存在电脑上。

## 启动

安装 Node.js 后，在本目录运行：

```powershell
node server.js
```

默认地址：

```text
http://127.0.0.1:8787
```

## 填写 cURL

推荐把浏览器复制出来的完整 cURL 保存到文件：

```text
curls/page1.txt
curls/page2.txt
curls/page3.txt
```

每个文件对应 MusicFree 的一页。文件内容必须是完整的 `Copy as cURL`，不要夹杂说明文字。

## 测试

```text
http://127.0.0.1:8787/health
http://127.0.0.1:8787/search?keyword=一笑江湖&page=1
```

## 手机访问

本地测试通过后，用 Cloudflare Tunnel 暴露公网 HTTPS：

```powershell
cloudflared tunnel --url http://127.0.0.1:8787
```

然后把得到的 `https://xxxx.trycloudflare.com` 填入 MusicFree 插件变量 `proxyUrl`。

## 可选 token

如果 `.env` 里设置：

```text
PROXY_TOKEN=your-token
```

手机插件变量 `token` 也要填写同样的值。
