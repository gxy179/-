# MusicFree 抖音音源插件

这是一个用于 [MusicFree](https://github.com/maotoumao/MusicFree) 的抖音音源插件。

插件通过复制抖音网页版 Network 请求里的 `Copy as cURL` 参数，在 MusicFree 中搜索抖音公开视频，并将视频播放地址作为音频源播放。

## 插件地址

手机 MusicFree 从网络安装插件时，填写下面的地址：

```text
https://raw.githubusercontent.com/gxy179/musicfree-douyin-plugin/main/douyin/index.js
```

如果上面的 raw 地址访问不稳定，可以尝试：

```text
https://github.com/gxy179/musicfree-douyin-plugin/raw/main/douyin/index.js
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

## 当前版本

```text
0.0.14
```
