import { promises as fs } from "node:fs";
import path from "node:path";

const demoRoot = path.join(process.cwd(), "demo-archive");
const owner = "archive.hero@hotmail.com";

const contacts = [
  {
    address: "starlight_sam@hotmail.com",
    alias: "★ Sam // saving the galaxy one mixtape at a time ★",
    sessions: [
      {
        date: "2005-10-14",
        format: "html",
        messages: [
          ["contact", "u still coming to the LAN party tomorrow??"],
          ["owner", "obviously :D i have snacks and two extension cords"],
          ["contact", "legend. bring the playlist too"],
          ["owner", "it is 70% pop punk and 30% dramatic movie soundtracks"],
          ["contact", "so basically perfect"],
        ],
      },
      {
        date: "2006-06-03",
        format: "html",
        omitStatus: true,
        messages: [
          ["owner", "did you finish the history presentation?"],
          ["contact", "yes but every slide has a different transition"],
          ["owner", "as the designers of powerpoint intended"],
          ["contact", "the title spins in. it is very professional"],
        ],
      },
      {
        date: "2008-07-12T21.14.08+0200",
        format: "xml-bundle",
        messages: [
          ["contact", "new camera arrived!!"],
          ["owner", "how many megapixels"],
          ["contact", "TEN. basically cinema"],
          ["owner", "take a photo of the moon immediately"],
          ["contact", "it is currently a white dot but an artistic white dot https://example.com/moon.jpg"],
          ["owner", "upload it with a 14 paragraph blog post at https://example.com/moon-review"],
        ],
      },
      {
        date: "2009-03-21T19.42.15+0100",
        format: "xml-file",
        messages: [
          ["owner", "movie night?"],
          ["contact", "yes but no three hour director cuts this time"],
          ["owner", "that removes all my options"],
          ["contact", "pick something with explosions and a runtime under 100 minutes"],
          ["owner", "challenge accepted"],
          ["contact", "brb making popcorn"],
        ],
      },
    ],
  },
  {
    address: "pixelpirate@hotmail.com",
    alias: "PixelPirate // currently respawning",
    sessions: [
      {
        date: "2005-11-02",
        format: "html",
        messages: [
          ["contact", "my new website has a visitor counter"],
          ["owner", "how many visitors"],
          ["contact", "12 but 9 are me testing it"],
          ["owner", "internet celebrity already"],
        ],
      },
      {
        date: "2007-09-08T16.20.11+0200",
        format: "xml-file",
        messages: [
          ["contact", "server is up"],
          ["owner", "joining now"],
          ["contact", "password is waffles"],
          ["owner", "excellent security"],
          ["contact", "nobody will ever guess"],
        ],
      },
      {
        date: "2009-01-17T22.03.48+0100",
        format: "xml-bundle",
        messages: [
          ["owner", "that was the greatest comeback in gaming history"],
          ["contact", "we were losing for forty minutes"],
          ["owner", "strategic suspense"],
          ["contact", "sure lets call it that"],
        ],
      },
    ],
  },
  {
    address: "x_sk8r_lex_x@hotmail.com",
    alias: "xX Lex Xx  //  homework is temporary, kickflips are forever",
    sessions: [
      {
        date: "2005-09-19",
        format: "html",
        messages: [
          ["contact", "meet at the park after school?"],
          ["owner", "yep bringing the tiny camera"],
          ["contact", "today is the day i land it"],
          ["owner", "i believe in both you and the protective power of knee pads"],
        ],
      },
      {
        date: "2008-04-05T13.10.32+0200",
        format: "xml-file",
        messages: [
          ["owner", "weather says rain"],
          ["contact", "indoor arcade then"],
          ["owner", "air hockey tournament?"],
          ["contact", "prepare to lose with dignity"],
        ],
      },
    ],
  },
  {
    address: "coffeeandcode@hotmail.com",
    alias: "Maya ☕ compiling... please wait",
    sessions: [
      {
        date: "2006-02-11",
        format: "html",
        messages: [
          ["owner", "my guestbook stopped working"],
          ["contact", "did you upload the script"],
          ["owner", "define upload"],
          ["contact", "i have identified the bug"],
        ],
      },
      {
        date: "2009-05-29T18.33.21+0200",
        format: "xml-bundle",
        messages: [
          ["contact", "the app finally builds"],
          ["owner", "ship it before it changes its mind"],
          ["contact", "too late i renamed one variable"],
          ["owner", "see you next week"],
        ],
      },
    ],
  },
  {
    address: "dj_lunarbeam@hotmail.com",
    alias: "DJ LunarBeam ♪ now playing: something legally obtained",
    sessions: [
      {
        date: "2005-12-31",
        format: "html",
        messages: [
          ["contact", "playlist is ready for tonight"],
          ["owner", "does it contain the song"],
          ["contact", "it contains THREE remixes of the song"],
          ["owner", "this is why you are in charge"],
        ],
      },
      {
        date: "2008-08-16T23.01.04+0200",
        format: "xml-file",
        messages: [
          ["owner", "what was that last track"],
          ["contact", "the one with the synth or the other one with the synth"],
          ["owner", "yes"],
          ["contact", "helpful as always"],
        ],
      },
    ],
  },
  {
    address: "captain_pancake@hotmail.com",
    alias: "Captain Pancake (brb, breakfast)",
    sessions: [
      {
        date: "2007-03-04T10.22.17+0100",
        format: "xml-file",
        messages: [
          ["contact", "important question"],
          ["owner", "go ahead"],
          ["contact", "pancakes or waffles"],
          ["owner", "waffles have structural integrity"],
          ["contact", "friendship temporarily suspended"],
        ],
      },
      {
        date: "2009-06-07T11.08.52+0200",
        format: "xml-bundle",
        messages: [
          ["owner", "brunch at eleven?"],
          ["contact", "already made a reservation"],
          ["owner", "you truly are the captain"],
          ["contact", "🫡"],
        ],
      },
    ],
  },
];

function escapeHtml(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function htmlLog(contact, session) {
  const [, month, day] = session.date.split("-");
  const startHour = 19 + ((Number(day) + Number(month)) % 3);
  const rows = session.messages.map(([speaker, body], index) => {
    const sender = speaker === "owner" ? owner : contact.address;
    const direction = speaker === "owner" ? "send" : "receive";
    const time = `${String(startHour).padStart(2, "0")}:${String(10 + index).padStart(2, "0")}:${String(12 + index * 3).padStart(2, "0")}`;
    return `<div class="${direction}"><span class="timestamp">${time}</span> <span class="sender">${sender}: </span><pre class="message">${escapeHtml(body)}</pre></div>`;
  });
  if (!session.omitStatus) {
    rows.push(`<div class="status">${escapeHtml(contact.alias)} heeft zich afgemeld (${startHour}:${10 + session.messages.length}:59)</div>`);
  }

  return `﻿${rows.join("\n")}\n`;
}

function xmlLog(contact, session) {
  const normalizedDate = session.date.replace(/(\d{4})-(\d{2})-(\d{2})T(\d{2})\.(\d{2})\.(\d{2})([+-]\d{4})/, "$1-$2-$3T$4:$5:$6$7");
  const isoDate = normalizedDate.replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
  const messages = session.messages.map(([speaker, body], index) => {
    const sender = speaker === "owner" ? owner : contact.address;
    const alias = speaker === "contact" ? ` alias="${escapeHtml(contact.alias)}"` : "";
    const base = new Date(isoDate).getTime() + index * 27_000;
    return `<message sender="${sender}" time="${new Date(base).toISOString()}"${alias}><div><span style="font-family: Segoe UI; font-size: 11pt;">${escapeHtml(body)}</span></div></message>`;
  });

  return `<?xml version="1.0" encoding="UTF-8" ?>\n<chat xmlns="http://purl.org/net/ulf/ns/0.4-02" account="${owner}" service="MSN"><event type="windowOpened" sender="${owner}" time="${isoDate}"/>\n${messages.join("\n")}\n<event type="windowClosed" sender="${owner}" time="${isoDate}"/>\n</chat>\n`;
}

await fs.rm(demoRoot, { recursive: true, force: true });
await fs.mkdir(demoRoot, { recursive: true });

for (const contact of contacts) {
  const contactDirectory = path.join(demoRoot, contact.address);
  await fs.mkdir(contactDirectory, { recursive: true });

  for (const session of contact.sessions) {
    const extension = session.format === "html" ? "AdiumHTMLLog" : "chatlog";
    const baseName = `${contact.address} (${session.date}).${extension}`;

    if (session.format === "html") {
      await fs.writeFile(path.join(contactDirectory, baseName), htmlLog(contact, session), "utf8");
      continue;
    }

    if (session.format === "xml-file") {
      await fs.writeFile(path.join(contactDirectory, baseName), xmlLog(contact, session), "utf8");
      continue;
    }

    const bundleDirectory = path.join(contactDirectory, baseName);
    await fs.mkdir(bundleDirectory, { recursive: true });
    await fs.writeFile(path.join(bundleDirectory, `${baseName.replace(/\.chatlog$/, "")}.xml`), xmlLog(contact, session), "utf8");
  }
}

console.log(`Generated ${contacts.reduce((total, contact) => total + contact.sessions.length, 0)} fictional conversations for ${contacts.length} contacts.`);
