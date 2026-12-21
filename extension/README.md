# Pinako browser extension

Save art to Pinako while browsing: right-click an image or a page
and choose **Send to Pinako**, or use the toolbar button to pick a folder and
tags, or to pick images from the page. Chrome, Edge and Brave (Manifest V3).

```sh
cd extension
npm install
npm test          # unit tests (vitest)
npm run build     # type check, build to dist/ and pack pinako-extension.zip
```

To try it, open `chrome://extensions`, turn on Developer mode, choose
**Load unpacked** and pick `extension/dist`. The client image builds the zip
too and serves it at `/pinako-extension.zip` (Settings › Account › Browser
extension).

The extension imports the web app's design tokens and a few helpers from
`client/src` (the `@` alias), so `client/` must sit next to it.
