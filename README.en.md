[简体中文](README.md) · **English**

# Marginalia 旁译

**[Download the latest Chrome extension (ZIP)][download]** · [Release notes](https://github.com/neobinary997/marginalia-x/releases/latest)

[download]: https://github.com/neobinary997/marginalia-x/releases/latest/download/marginalia-x.zip

**Read posts on X in the original language and get Simplified Chinese translations on demand.** Translate a whole post or just the phrase that caught your eye. When you revisit a translated post, Marginalia shows the saved translation beneath the original.

[Why I built Marginalia](#why-i-built-marginalia) · [Quick start](#quick-start) · [Examples](#examples) · [Privacy](#privacy) · [FAQ](#faq) · [Contributing](CONTRIBUTING.md)

![An X post with the original English text above its Chinese translation](docs/images/cover-en.png)

## Why I built Marginalia

I used to follow AI news on Bilibili, Douyin, and WeChat Channels. I kept noticing that many of the videos I watched started with a post on X (Twitter). By the time a video reached me, the conversation had often moved on, and some of the context had been lost along the way.

I wanted to hear directly from the researchers and developers behind the work. When a new model comes out, I’m just as curious about how the team answers tough questions in the replies as I am about the announcement itself.

Reading in English takes me a little longer. Every time I had to copy a sentence, switch to a translation tool, and find my place again, I lost the thread. So I built Marginalia. I wanted browsing X to feel as easy as scrolling through Weibo, with the original always in view and a Chinese translation one click away.

**I wanted to get closer to the source and make up my own mind.**

## Quick start

You’ll need Chrome 112 or later and access to a model that supports the OpenAI Chat Completions API. You can use a hosted service or run a model locally. **The extension interface is in Simplified Chinese.** The steps below include the labels you’ll see.

1. [Download the latest extension ZIP][download] and extract it to a folder you plan to keep.
2. Open `chrome://extensions/`, enable **Developer mode**, and click **Load unpacked**. Select the extracted folder that contains `manifest.json`.
3. Open **旁译** from Chrome’s Extensions menu. Enter the API URL (**API 地址**), model ID (**模型名称**), and API key if required. Grant access to your chosen service when prompted.
4. Click **测试连接** (Test connection) to send a sample sentence. Your provider may charge for this request. Click **保存设置** (Save settings) to apply the configuration.
5. Refresh any open X tabs. Click **翻译成中文** (Translate to Chinese) below a post to see the translation inline.

<details>
<summary>Which API URL should I enter?</summary>

Use the model ID supplied by your provider. The examples below show how Marginalia resolves the URL.

| URL you enter | Endpoint Marginalia calls |
| --- | --- |
| `https://api.example.com` | `https://api.example.com/v1/chat/completions` |
| `https://gateway.example.com/openai/v1` | `https://gateway.example.com/openai/v1/chat/completions` |
| `http://localhost:1234/v1/chat/completions` | The same URL |

Remote services require HTTPS. HTTP is supported on `localhost` and `127.0.0.1`. Leave the key blank if your service doesn’t require authentication. Services that only offer the Responses API are currently unsupported.

</details>

## Examples

![Left: translating a selected technical term in dark mode. Right: configuring a local model in the toolbar popup.](docs/images/examples.png)

View full size · [Selection popup](docs/images/selection.png) · [Model settings](docs/images/settings.png)

*The extension rendered these examples on a local demo page using fictional posts, sample translations, and a mock configuration.*

- **Translate a post.** Read posts, replies, quoted posts, and profile bios alongside their translations. Collapse the translation with **收起译文** or try again with **重新翻译**. A failed retry leaves the previous translation intact.
- **Follow a conversation.** Marginalia uses relevant text already on the page to help the model interpret pronouns and technical terms. It doesn’t fetch the rest of the thread.
- **Look up a phrase.** Select text and click **翻译选中内容**. The popup shows the translation of just the selection. Press Esc or click outside to dismiss it. Editable fields are excluded.
- **Revisit a translation.** Saved translations reappear automatically on posts. Translating the same selection in the same context reuses its cached result. Switching models keeps your previous translations.

## Privacy

Scrolling through X only checks the local cache. When you request a new translation, Marginalia sends the text and relevant context to the service you chose. The extension has no translation server of its own and collects no browsing analytics.

Your API key and translations stay in your Chrome profile between sessions. The key is sent to your configured provider for authentication. Only use providers you trust and avoid translating sensitive content. See the [privacy guide in Chinese](PRIVACY.md) for details about permissions, storage, and deleting data.

## FAQ

**Why does the button say 翻译可见部分 (Translate visible text)?**

X has collapsed a long post. Expand it before translating to include the full text. Expanding a post or editing its contents changes the source text, so you’ll need to request a new translation.

**What if the translate button is missing?**

Refresh the tab. X sometimes changes the page layout. If a post still has no button, select the text instead. Images, audio, video, and text you can’t select are currently unsupported.

**How do I update without losing my settings?**

[Download the latest ZIP][download] and extract its contents into the folder you originally loaded in Chrome. Click **Reload** for Marginalia at `chrome://extensions/`, then refresh X. Uninstalling the extension deletes its local settings and cache.

**What if the connection test fails?**

Check the API URL, model ID, and site permission. Requests time out after 26 seconds. If your provider redirects requests, enter the final endpoint directly. Before reporting an issue, remove account details, keys, request headers, and private content from screenshots.

---

[Development](CONTRIBUTING.md) · [Design](docs/design.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)

Marginalia is an independent project unaffiliated with X Corp. All trademarks belong to their respective owners.
