[English](README.md) · **简体中文**

# 旁译 Marginalia

**[下载最新版 Chrome 扩展（ZIP）][download]** · [查看更新说明](https://github.com/neobinary997/marginalia-x/releases/latest)

[download]: https://github.com/neobinary997/marginalia-x/releases/latest/download/marginalia-x.zip

**在 X 上按需阅读中文译文的 Chrome 扩展。** 浏览时保留原文，遇到感兴趣的帖子或没看懂的术语再点翻译。回到同一条帖子，已保存的译文会自动显示。

[安装与配置](#安装与配置) · [使用示例](#使用示例) · [常见问题](#常见问题) · [隐私说明](PRIVACY.md) · [参与开发](CONTRIBUTING.md)

![旁译将整条帖子的中文译文放在原文下方，可收起或重新翻译](docs/images/cover.png)

## 安装与配置

需要 Chrome 112 或更新版本，以及一个兼容 OpenAI Chat Completions 的模型服务。可以使用自己的 API Key，也可以连接本机运行的模型。

1. [下载最新版插件安装包][download]，将 ZIP 解压到一个长期保留的文件夹。
2. 在地址栏输入 `chrome://extensions/`，开启「开发者模式」，点击「加载已解压的扩展程序」，选择解压后直接包含 `manifest.json` 的文件夹。
3. 点击浏览器扩展菜单里的「旁译」。在弹窗填写 API 地址、模型名称和密钥，允许访问你指定的服务。点击「测试连接」会发送一句示例，可能产生少量费用。**测试成功后还需要点击「保存设置」。**
4. 刷新已打开的 X 页面。找到一条帖子，点击「翻译成中文」即可在原文下方阅读。

<details>
<summary>API 地址应该怎么填？</summary>

模型名称使用服务商给出的模型 ID。下表中的地址仅作格式示例。

| 你填写的地址 | 旁译请求的接口 |
| --- | --- |
| `https://api.example.com` | `https://api.example.com/v1/chat/completions` |
| `https://gateway.example.com/openai/v1` | `https://gateway.example.com/openai/v1/chat/completions` |
| `http://localhost:1234/v1/chat/completions` | 原地址 |

远程地址要求 HTTPS。本机支持 `http://localhost` 或 `http://127.0.0.1`。无需认证时可将密钥留空。暂不支持仅提供 Responses API 的服务。

</details>

## 使用示例

![左侧为划词翻译浮窗，右侧为工具栏中的模型设置](docs/images/examples.png)

单独查看大图　[划词翻译](docs/images/selection.png) · [模型设置](docs/images/settings.png)

*图中界面由插件代码在本地示例页渲染。帖子、译文和配置均为演示数据。*

- **看一条帖子**　正文、回复、引用和个人简介都提供翻译入口。译文可以收起，重新翻译失败时仍保留旧结果。
- **读一段讨论**　页面上有相关上文时，旁译会把它作为参考，帮助模型理解代词和术语。不会另行抓取整条讨论。
- **查一个说法**　选中网页文字，再点「翻译选中内容」。浮窗只显示选中部分的译文，按 Esc 或点击别处关闭。编辑框中的内容不参与划词翻译。
- **回看已读内容**　整条译文自动恢复。划词时，相同内容和语境可复用上次结果。切换模型不会删除已有译文，想换个译法可以点击「重新翻译」。

## 数据留在哪里？

滚动信息流只查本机缓存。翻译新内容时，原文和相关上下文会发送给你配置的服务。旁译没有自建翻译服务器，也不收集浏览统计。

密钥和译文保存在当前 Chrome 用户配置中。请只使用可信服务，避免翻译不希望第三方看到的内容。查看[数据流向、权限和清理方式](PRIVACY.md)。

## 常见问题

**为什么有时显示「翻译可见部分」？**
X 折叠了长帖。先点击「显示更多」再翻译，可以读到更完整的译文。展开全文或原文发生编辑后，需要重新点击翻译。

**页面没有翻译按钮怎么办？**
先刷新页面。X 不同版本的页面结构可能有差异，暂时可以选中文字翻译。图片、音视频和无法选中的文字暂不支持。

**怎么升级并保留数据？**
[下载最新版安装包][download]，将压缩包内的文件解压到原安装目录并覆盖旧文件。到 `chrome://extensions/` 点击旁译的「重新加载」，再刷新 X。请勿先卸载，卸载会删除本地配置和缓存。

**连接失败怎么办？**
检查地址、模型 ID 和服务授权。请求超时限制为 26 秒。如果服务返回重定向，请直接填写最终接口地址。提交问题前请移除截图中的账号、密钥、请求头和私人内容。

---

[开发与测试](CONTRIBUTING.md) · [技术设计](docs/design.md) · [更新记录](CHANGELOG.md) · [MIT 许可证](LICENSE)

旁译是独立开发的扩展，与 X Corp. 无隶属关系。X 及相关品牌标识归各自权利人所有。
