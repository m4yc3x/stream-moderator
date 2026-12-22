# Stream Moderator

When a stream goes live on YouTube, Twitch, and Kick, Stream Moderator keeps the video and all three chats in one desktop window. Follow the conversation in **Merged**, where each message shows which platform it came from. If something needs your attention, pause the feed, search recent messages, and select one to find it in the original chat and use that platform's moderation tools. Switch to **Columns** to follow each chat separately.

Note: This software was made entirely by an LLM.

## Getting started

No API keys required.

With Node.js 24 installed, run these commands from the project folder.

```sh
npm ci
npm start
```

Sign in and add your streams under **Channels**. Twitch and Kick reconnect automatically. Add the current YouTube live link each session to enable its player.

## Merged

![Live video and YouTube chat beside a chronological feed with platform labels and filters](docs/merged.png)

## Columns

![YouTube video and live chat alongside separate Twitch and Kick chats](docs/columns.png)
