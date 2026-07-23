# NEXORA Welcome

NEXORA Welcome is a production-ready Discord bot that greets new members with a premium 1920x1080 black-and-purple welcome card. Every card uses live Discord data: avatar, display name, username, guild name, guild icon, member count, and the card's real-time generation timestamp.

## Requirements

- Node.js 22 or newer
- A Discord application and bot token
- A server where you can invite and configure the bot

## Installation

Open a terminal in this folder and install the dependencies:

```bash
npm install
```

Copy `.env.example` to `.env`, then fill in both values:

```env
TOKEN=your_discord_bot_token
WELCOME_CHANNEL_ID=your_welcome_channel_id
```

To copy a channel ID, enable **Developer Mode** in Discord under **User Settings → Advanced**, right-click the welcome channel, and choose **Copy Channel ID**.

Never commit or share the `.env` file.

## Discord application setup

1. Open the [Discord Developer Portal](https://discord.com/developers/applications).
2. Select your application, open **Bot**, and enable **Server Members Intent**.
3. Open **OAuth2 → URL Generator**.
4. Select the `bot` and `applications.commands` scopes.
5. Grant these bot permissions:
   - View Channels
   - Send Messages
   - Attach Files
   - Use Application Commands
6. Use the generated URL to invite the bot to your server.

## Running

Production:

```bash
npm start
```

Development with automatic restart:

```bash
npm run dev
```

Validate the JavaScript without connecting to Discord:

```bash
npm run check
```

## Slash command registration

The bot registers the global `/test` command automatically when it becomes ready. Global Discord commands may take up to one hour to appear after their first registration.

Only members with the **Administrator** permission can see and use `/test`. It generates a welcome card for the administrator who runs it, so nobody needs to leave and rejoin during testing.

## Folder structure

```text
NexoraWelcomeBot/
├── assets/
│   ├── avatars/
│   ├── backgrounds/
│   │   └── welcome.png
│   ├── fonts/
│   │   ├── Orbitron-Bold.ttf
│   │   ├── Poppins-Bold.ttf
│   │   └── Poppins-Regular.ttf
│   ├── icons/
│   │   ├── calendar.png
│   │   ├── discord.png
│   │   ├── group.png
│   │   └── star.png
│   ├── output/
│   └── overlays/
├── .env.example
├── .gitignore
├── index.js
├── package-lock.json
├── package.json
└── README.md
```

## Screenshots

The bundled card background is available at `assets/backgrounds/welcome.png`. Run `/test` in Discord to see the final card populated with your real server and account data.

## Troubleshooting

- **Members join but no message appears:** verify `WELCOME_CHANNEL_ID`, enable **Server Members Intent**, and confirm the bot can view and send files in the channel.
- **`/test` does not appear:** confirm the invite included `applications.commands`, restart the bot, and allow time for global registration.
- **Image generation fails:** do not rename or delete the files under `assets/backgrounds` and `assets/fonts`.
- **Canvas installation fails:** use a supported Node.js LTS version and reinstall with `npm install`.

## Discloud Hosting

This bot is fully configured and ready to be hosted on [Discloud](https://discloudbot.com/).

1. Ensure your `.env` is correctly setup or configure the environment variables on the Discloud dashboard.
2. The `discloud.config` is already provided.
3. Zip the following files and folders:
   - `assets/`
   - `index.js`
   - `package.json`
   - `discloud.config`
   *(Do NOT include `node_modules` or `.env` in the zip if you set variables in the dashboard)*
4. Upload the zip file to Discloud and start the application.
