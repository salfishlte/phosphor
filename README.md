# phosphor

<p>
  <img src="https://img.shields.io/github/stars/salfishlte/phosphor?style=for-the-badge&color=21262d&labelColor=161b22" height="34" alt="Stars" />
  <img src="https://img.shields.io/github/last-commit/salfishlte/phosphor?style=for-the-badge&color=21262d&labelColor=161b22" height="34" alt="Last Commit" />
  <img src="https://img.shields.io/github/repo-size/salfishlte/phosphor?style=for-the-badge&color=21262d&labelColor=161b22" height="34" alt="Repo Size" />
</p>

phosphor is a zero-backend web client for llm apis.

- built with vanilla html, css, and js — no build step.
- connects to google, openrouter, openai, groq, xai, and local endpoints.
- stores api keys, system rules, and chats strictly in localstorage.
- supports thinking levels, thought streams, and token speed stats.
- handles images, file attachments, and a side-by-side code viewer.

## usage

you can use the hosted version on [github pages](https://salfishlte.github.io/phosphor/) or run it locally by opening `index.html` in your browser.

add your api key in **settings**. if you host your ai locally, use the `url | key` format:

```text
http://localhost:11434/v1 | key
