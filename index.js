require('dotenv').config({ quiet: true });

const fs = require('fs');
const path = require('path');
const {
  AttachmentBuilder,
  Client,
  Events,
  GatewayIntentBits,
  PermissionFlagsBits,
  RESTJSONErrorCodes,
  SlashCommandBuilder,
  version: discordJsVersion,
} = require('discord.js');
const {
  createCanvas,
  loadImage,
  registerFont,
} = require('canvas');

const APP_NAME = 'NEXORA Welcome';
const CARD_WIDTH = 1920;
const CARD_HEIGHT = 1080;
const ROOT_DIR = __dirname;
const ASSETS_DIR = path.join(ROOT_DIR, 'assets');
const BACKGROUND_PATH = path.join(ASSETS_DIR, 'backgrounds', 'welcome.png');
const FONT_DIR = path.join(ASSETS_DIR, 'fonts');

const FONT_PATHS = {
  orbitron: path.join(FONT_DIR, 'Orbitron-Bold.ttf'),
  poppinsBold: path.join(FONT_DIR, 'Poppins-Bold.ttf'),
  poppinsRegular: path.join(FONT_DIR, 'Poppins-Regular.ttf'),
};

const REQUIRED_FILES = [
  BACKGROUND_PATH,
  FONT_PATHS.orbitron,
  FONT_PATHS.poppinsBold,
  FONT_PATHS.poppinsRegular,
];

const testCommand = new SlashCommandBuilder()
  .setName('test')
  .setDescription('Generate your NEXORA welcome card.')
  .setDMPermission(false)
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

let backgroundImage;
let shuttingDown = false;

/**
 * Emits consistent, timestamped logs that remain readable in process managers.
 */
function log(level, message, error) {
  const prefix = `[${new Date().toISOString()}] [${level.toUpperCase()}]`;
  const writer = level === 'error' ? console.error : console.log;
  writer(`${prefix} ${message}`);

  if (error) {
    writer(error instanceof Error ? error.stack : error);
  }
}

/**
 * Validates local assets and registers bundled fonts before Discord connects.
 */
function initializeAssets() {
  for (const filePath of REQUIRED_FILES) {
    if (!fs.existsSync(filePath)) {
      throw new Error(`Required asset is missing: ${filePath}`);
    }
  }

  registerFont(FONT_PATHS.orbitron, {
    family: 'Orbitron',
    weight: 'bold',
  });
  registerFont(FONT_PATHS.poppinsBold, {
    family: 'Poppins',
    weight: 'bold',
  });
  registerFont(FONT_PATHS.poppinsRegular, {
    family: 'Poppins',
    weight: 'normal',
  });
}

/**
 * Draws a rounded rectangle, compatible with every supported Canvas release.
 */
function roundedRect(ctx, x, y, width, height, radius) {
  const safeRadius = Math.min(radius, width / 2, height / 2);

  ctx.beginPath();
  ctx.moveTo(x + safeRadius, y);
  ctx.arcTo(x + width, y, x + width, y + height, safeRadius);
  ctx.arcTo(x + width, y + height, x, y + height, safeRadius);
  ctx.arcTo(x, y + height, x, y, safeRadius);
  ctx.arcTo(x, y, x + width, y, safeRadius);
  ctx.closePath();
}

/**
 * Reduces a font size until the supplied text fits within a fixed width.
 */
function fitFont(ctx, text, maxWidth, startSize, minSize, family) {
  let size = startSize;

  while (size > minSize) {
    ctx.font = `bold ${size}px "${family}"`;
    if (ctx.measureText(text).width <= maxWidth) {
      break;
    }
    size -= 2;
  }

  return size;
}

/**
 * Truncates unusually long Discord values without breaking the card layout.
 */
function truncateText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) {
    return text;
  }

  let value = text;
  while (value.length > 1 && ctx.measureText(`${value}…`).width > maxWidth) {
    value = value.slice(0, -1);
  }

  return `${value}…`;
}

/**
 * Fetches remote Discord artwork into memory with a timeout and status checks.
 */
async function fetchImage(url, label) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(12_000),
    headers: { 'User-Agent': `${APP_NAME}/1.0` },
  });

  if (!response.ok) {
    throw new Error(`Could not download ${label} (${response.status}).`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  return loadImage(buffer);
}

/**
 * Draws a neon circular image with a shadow, glow, and crisp white border.
 */
function drawCircularImage(ctx, image, centerX, centerY, radius) {
  ctx.save();
  ctx.shadowColor = 'rgba(145, 55, 255, 0.95)';
  ctx.shadowBlur = 55;
  ctx.fillStyle = '#8f35ff';
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius + 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(
    image,
    centerX - radius,
    centerY - radius,
    radius * 2,
    radius * 2,
  );
  ctx.restore();

  ctx.save();
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#ffffff';
  ctx.shadowColor = 'rgba(180, 94, 255, 0.9)';
  ctx.shadowBlur = 20;
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius + 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * Renders a compact label/value pair in the information rail.
 */
function drawSidebarValue(ctx, value, y, options = {}) {
  const {
    maxWidth = 220,
    startSize = 22,
    minSize = 14,
  } = options;

  ctx.save();
  const size = fitFont(
    ctx,
    value,
    maxWidth,
    startSize,
    minSize,
    'Poppins',
  );
  ctx.font = `bold ${size}px "Poppins"`;
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(163, 73, 255, 0.9)';
  ctx.shadowBlur = 10;
  ctx.fillText(truncateText(ctx, value, maxWidth), 142, y);
  ctx.restore();
}

/**
 * Builds a complete 1920x1080 card from real Discord guild/member data.
 */
async function generateWelcomeCard(member) {
  if (!backgroundImage) {
    backgroundImage = await loadImage(BACKGROUND_PATH);
  }

  const canvas = createCanvas(CARD_WIDTH, CARD_HEIGHT);
  const ctx = canvas.getContext('2d');

  ctx.antialias = 'subpixel';
  ctx.patternQuality = 'best';
  ctx.quality = 'best';
  ctx.textDrawingMode = 'path';

  // Scale the bundled artwork to the required 1920x1080 export resolution.
  ctx.drawImage(backgroundImage, 0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Add a glass panel so dynamic content stays readable over the artwork.
  ctx.save();
  roundedRect(ctx, 465, 175, 1215, 735, 48);
  ctx.fillStyle = 'rgba(3, 1, 12, 0.72)';
  ctx.shadowColor = 'rgba(132, 40, 255, 0.7)';
  ctx.shadowBlur = 40;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(183, 103, 255, 0.75)';
  ctx.stroke();
  ctx.restore();

  const avatarUrl = member.user.displayAvatarURL({
    extension: 'png',
    forceStatic: true,
    size: 1024,
  });
  const avatar = await fetchImage(avatarUrl, 'member avatar');
  drawCircularImage(ctx, avatar, 800, 515, 205);

  // Use the guild icon when available; otherwise draw a polished letter mark.
  const guildIconUrl = member.guild.iconURL({
    extension: 'png',
    forceStatic: true,
    size: 256,
  });

  if (guildIconUrl) {
    try {
      const guildIcon = await fetchImage(guildIconUrl, 'guild icon');
      drawCircularImage(ctx, guildIcon, 1560, 285, 66);
    } catch (error) {
      log('warn', 'Guild icon could not be loaded; using the guild initial.', error);
      drawGuildInitial(ctx, member.guild.name, 1560, 285);
    }
  } else {
    drawGuildInitial(ctx, member.guild.name, 1560, 285);
  }

  const displayName = member.displayName || member.user.globalName || member.user.username;
  const username = member.user.username;
  // A card represents this welcome event, so both real joins and /test use
  // the exact date and time at which the image is generated.
  const joinedAt = new Date();
  const dateFormatter = new Intl.DateTimeFormat('en-US', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const timeFormatter = new Intl.DateTimeFormat('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
    timeZoneName: 'short',
  });
  const joinedDate = dateFormatter.format(joinedAt);
  const joinedTime = timeFormatter.format(joinedAt);

  ctx.save();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#bd72ff';
  ctx.shadowColor = 'rgba(164, 65, 255, 0.95)';
  ctx.shadowBlur = 22;
  ctx.font = 'bold 54px "Orbitron"';
  ctx.fillText('WELCOME', 1070, 370);

  const displayNameSize = fitFont(ctx, displayName, 530, 76, 38, 'Poppins');
  ctx.font = `bold ${displayNameSize}px "Poppins"`;
  ctx.fillStyle = '#ffffff';
  ctx.shadowBlur = 14;
  ctx.fillText(displayName, 1070, 465);

  ctx.shadowBlur = 0;
  ctx.font = 'normal 29px "Poppins"';
  ctx.fillStyle = '#cfc7dc';
  ctx.fillText(`@${truncateText(ctx, username, 470)}`, 1070, 515);

  ctx.font = 'bold 34px "Poppins"';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('Welcome to', 1070, 595);

  const guildNameSize = fitFont(ctx, member.guild.name, 520, 48, 30, 'Orbitron');
  ctx.font = `bold ${guildNameSize}px "Orbitron"`;
  ctx.fillStyle = '#b55cff';
  ctx.fillText(member.guild.name, 1070, 655);

  ctx.font = 'bold 30px "Poppins"';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`Member #${member.guild.memberCount.toLocaleString('en-US')}`, 1070, 730);

  ctx.font = 'normal 24px "Poppins"';
  ctx.fillStyle = '#cfc7dc';
  ctx.fillText('Joined:', 1070, 785);
  ctx.fillText(joinedDate, 1070, 825);
  ctx.fillText(joinedTime, 1070, 862);
  ctx.restore();

  // Populate the data rail embedded in the supplied NEXORA artwork.
  drawSidebarValue(ctx, username, 478, {
    maxWidth: 220,
    startSize: 22,
    minSize: 15,
  });
  drawSidebarValue(ctx, member.user.id, 570, {
    maxWidth: 220,
    startSize: 19,
    minSize: 13,
  });
  drawSidebarValue(ctx, member.guild.memberCount.toLocaleString('en-US'), 665);
  drawSidebarValue(ctx, joinedDate, 755, {
    maxWidth: 220,
    startSize: 18,
    minSize: 14,
  });
  drawSidebarValue(ctx, joinedTime, 778, {
    maxWidth: 220,
    startSize: 17,
    minSize: 12,
  });
  drawSidebarValue(ctx, member.guild.name, 855);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = 'normal 25px "Poppins"';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
  ctx.shadowColor = 'rgba(150, 55, 255, 0.85)';
  ctx.shadowBlur = 14;
  ctx.fillText('Powered by NEXORA', CARD_WIDTH / 2 + 165, 970);
  ctx.restore();

  return canvas.toBuffer('image/png', {
    compressionLevel: 6,
    filters: canvas.PNG_ALL_FILTERS,
    resolution: 96,
  });
}

/**
 * Draws a fallback guild badge when a server has no usable icon.
 */
function drawGuildInitial(ctx, guildName, x, y) {
  ctx.save();
  ctx.fillStyle = '#6f19d7';
  ctx.shadowColor = '#a84dff';
  ctx.shadowBlur = 28;
  ctx.beginPath();
  ctx.arc(x, y, 72, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 68px "Orbitron"';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(guildName.trim().charAt(0).toUpperCase() || 'N', x, y + 4);
  ctx.restore();
}

/**
 * Creates and sends the welcome payload through any Discord send target.
 */
async function sendWelcome(target, member, options = {}) {
  const image = await generateWelcomeCard(member);
  const attachment = new AttachmentBuilder(image, {
    name: `nexora-welcome-${member.user.id}.png`,
    description: `Welcome card for ${member.displayName}`,
  });

  return target.send({
    content: `Welcome ${member}! 🎉\n\nEnjoy your stay.`,
    files: [attachment],
    allowedMentions: { users: [member.user.id] },
    ...options,
  });
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
  ],
  allowedMentions: {
    parse: [],
    repliedUser: false,
  },
});

client.once(Events.ClientReady, async (readyClient) => {
  try {
    await readyClient.application.commands.set([testCommand.toJSON()]);
    log('info', 'Global slash command /test registered successfully.');
  } catch (error) {
    log('error', 'Slash command registration failed.', error);
  }

  // Startup Validation
  try {
    const channelId = process.env.WELCOME_CHANNEL_ID;
    const channel = await readyClient.channels.fetch(channelId).catch(() => null);
    if (!channel) {
      log('error', `Startup Validation Failed: Welcome channel (${channelId}) not found or bot lacks access.`);
    } else {
      if (!channel.isTextBased() || !channel.isSendable()) {
        log('error', `Startup Validation Failed: Welcome channel (${channelId}) is not a sendable text channel.`);
      } else {
        log('info', `Startup Validation: Welcome channel exists and is sendable.`);
      }
      
      if ('guildId' in channel) {
        const guild = readyClient.guilds.cache.get(channel.guildId);
        if (guild) {
          const roleId = process.env.MEMBER_ROLE_ID;
          if (!roleId?.trim()) {
            log('warn', `Startup Validation: MEMBER_ROLE_ID is missing from the environment. Auto-role will be skipped.`);
          } else {
            const memberRole = guild.roles.cache.get(roleId.trim());
            if (!memberRole) {
              log('warn', `Startup Validation: Role with ID ${roleId} does not exist in guild ${guild.name}. Auto-role will be skipped.`);
            } else {
              log('info', `Startup Validation: Role "${memberRole.name}" (${roleId}) exists in guild ${guild.name}.`);
            }
          }
        }
      }
    }
  } catch (err) {
    log('error', 'Startup validation encountered an error.', err);
  }

  const memory = process.memoryUsage();
  const { version: botVersion } = require('./package.json');

  log('info', '==================================================');
  log('info', `Bot Name: ${readyClient.user.tag}`);
  log('info', `Version: ${botVersion}`);
  log('info', `Discord.js Version: ${discordJsVersion}`);
  log('info', `Node Version: ${process.version}`);
  log('info', `Guild Count: ${readyClient.guilds.cache.size.toLocaleString('en-US')}`);
  log(
    'info',
    `Memory Usage: RSS ${(memory.rss / 1024 / 1024).toFixed(2)} MB | Heap ${(memory.heapUsed / 1024 / 1024).toFixed(2)} MB`
  );
  log('info', `Ready Status: Online and Ready`);
  log('info', '==================================================');
});

client.on(Events.GuildMemberAdd, async (member) => {
  try {
    const channelId = process.env.WELCOME_CHANNEL_ID;
    const channel = await client.channels.fetch(channelId);

    if (!channel || !channel.isTextBased() || !channel.isSendable()) {
      log('error', `WELCOME_CHANNEL_ID ${channelId} is not a sendable text channel.`);
      return;
    }

    if ('guildId' in channel && channel.guildId !== member.guild.id) {
      return;
    }

    await sendWelcome(channel, member);
    log('info', `Welcomed ${member.user.tag} in ${member.guild.name}.`);
    
    // Auto Role
    const roleId = process.env.MEMBER_ROLE_ID;
    if (!roleId?.trim()) {
      log('warn', `Auto Role: MEMBER_ROLE_ID is missing from the environment. Skipping auto-role.`);
      return;
    }

    const role = member.guild.roles.cache.get(roleId.trim());
    if (!role) {
      log('warn', `Auto Role: Role with ID ${roleId} not found in guild ${member.guild.name}.`);
      return;
    }

    if (!member.guild.members.me.permissions.has(PermissionFlagsBits.ManageRoles)) {
      log('error', `Auto Role: Bot lacks Manage Roles permission in guild ${member.guild.name}.`);
      return;
    }

    if (member.guild.members.me.roles.highest.position <= role.position) {
      log('error', `Auto Role: Bot's highest role is equal to or below the target role "${role.name}" in guild ${member.guild.name}. Cannot assign it.`);
      return;
    }

    await member.roles.add(role);
    log('info', `Assigned role "${role.name}" to ${member.user.tag}.`);
  } catch (error) {
    if (error?.code === RESTJSONErrorCodes.MissingPermissions) {
      log('error', 'The bot lacks permission to perform this action (messages or roles).', error);
      return;
    }

    log('error', `Failed to process GuildMemberAdd for ${member.user.tag}.`, error);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'test') {
    return;
  }

  try {
    if (!interaction.inCachedGuild()) {
      await interaction.reply({
        content: 'This command can only be used inside a server.',
        ephemeral: true,
      });
      return;
    }

    if (!interaction.memberPermissions.has(PermissionFlagsBits.Administrator)) {
      await interaction.reply({
        content: 'You need the Administrator permission to use this command.',
        ephemeral: true,
      });
      return;
    }

    await interaction.deferReply();
    await sendWelcome(
      { send: (payload) => interaction.editReply(payload) },
      interaction.member,
    );
    log('info', `/test used by ${interaction.user.tag} in ${interaction.guild.name}.`);
  } catch (error) {
    log('error', 'The /test command failed.', error);

    const payload = {
      content: 'I could not generate the welcome card. Check the bot logs for details.',
      files: [],
    };

    try {
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply(payload);
      } else {
        await interaction.reply({ ...payload, ephemeral: true });
      }
    } catch (responseError) {
      log('error', 'Could not report the command failure to Discord.', responseError);
    }
  }
});

client.on(Events.Error, (error) => {
  log('error', 'Discord client error.', error);
});

client.on(Events.Warn, (warning) => {
  log('warn', warning);
});

process.on('unhandledRejection', (reason) => {
  log('error', 'Unhandled promise rejection was contained.', reason);
});

process.on('uncaughtException', (error) => {
  log('error', 'Uncaught exception was contained.', error);
});

async function shutdown(signal) {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  log('info', `${signal} received. Closing the Discord connection.`);
  client.destroy();
  process.exitCode = 0;
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

async function start() {
  try {
    if (!process.env.TOKEN?.trim()) {
      throw new Error('TOKEN is missing from the environment.');
    }

    if (!process.env.WELCOME_CHANNEL_ID?.trim()) {
      throw new Error('WELCOME_CHANNEL_ID is missing from the environment.');
    }

    initializeAssets();
    backgroundImage = await loadImage(BACKGROUND_PATH);
    await client.login(process.env.TOKEN.trim());
  } catch (error) {
    log('error', `${APP_NAME} could not start.`, error);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  start();
}

module.exports = {
  generateWelcomeCard,
  initializeAssets,
};
