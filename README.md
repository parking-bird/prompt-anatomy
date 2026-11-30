# Prompt Explainer

Long AI image and video prompts are hard to read. Paste one in, and Prompt Explainer splits it into short, easy-to-scan sections.

![Prompt Explainer showing a video prompt split into six colored sections](docs/screenshot.png)

### Two views

Switch between them with the **☰ Flat / ▦ Treemap** toggle above the results. Switching is instant and free: it redraws the result you already have, with no new OpenAI call. The app remembers your choice.

| ☰ Flat | ▦ Treemap |
|---|---|
| One card per section, details listed as rows | Nested boxes. Bigger box = more details in that section. Each detail is a tile. |
| Best for reading top to bottom | Best for seeing at a glance where the prompt spends its words |

![Treemap view: sections as nested boxes sized by how many details they hold](docs/screenshot-treemap.png)

```
Your long prompt → small server on your computer → OpenAI → sections on the page
```

| Section | What goes in it |
|---|---|
| 🎬 Scene | What is happening, actions, how things change over time |
| 👤 Persona | Who or what is in it: looks, clothing, pose, expression |
| 🌆 Atmosphere & Location | Place, time of day, weather, lighting, mood |
| 📷 Camera & Style | Shot type, lens, camera movement, art style, color grade |
| 🧩 Other Details | Aspect ratio, length, resolution, sound, settings |
| 🚫 Avoid | Negative prompts (only shown if the prompt has them) |

The AI only rearranges your prompt. It is told not to add or change details.

---

## What you need

1. **Node.js 18 or newer.** Download it from [nodejs.org](https://nodejs.org) (pick the "LTS" version).
   Check it with `node --version` in a terminal.
2. **Your own OpenAI API key.** Create one at [platform.openai.com/api-keys](https://platform.openai.com/api-keys).
   Your OpenAI account needs a little credit on it.

💡 There is nothing else to install. The app uses no extra packages, so you can skip `npm install`.

## Setup (one time)

**1. Download the code**

```
git clone https://github.com/parking-bird/prompt-explainer.git
cd prompt-explainer
```

**2. Create your settings file**

| Windows (Command Prompt) | Windows (PowerShell) | Mac / Linux |
|---|---|---|
| `copy .env.example .env` | `Copy-Item .env.example .env` | `cp .env.example .env` |

**3. Add your key**

Open the new `.env` file in any text editor. Paste your key after `OPENAI_API_KEY=`:

```
OPENAI_API_KEY=sk-your-key-here
```

⚠️ Never share your `.env` file or commit it to Git. It holds your key. The project's `.gitignore` already keeps it out of Git.

## Run it

```
npm start
```

Open **http://127.0.0.1:3000** in your browser. Paste a prompt, or click **Try an example**, then click **Break it down**.

To stop the app, press `Ctrl+C` in the terminal.

---

## Cost and speed

Every run uses your own OpenAI credit. Numbers below are from testing with one real prompt (about 1,000 characters):

| Thinking setting | Time per prompt | Cost per prompt | Quality |
|---|---|---|---|
| `medium` (default here) | about 5–11 seconds | about $0.007 (¾ of a cent) | Best: one detail per row, nothing dropped |
| `none` (off) | about 3 seconds | about $0.0025 (¼ of a cent) | Good, but packs details together and may drop small ones |

Prices are based on OpenAI's listed rates for `gpt-5.4-mini` in November 2026. Check [OpenAI's pricing](https://openai.com/api/pricing/) for current rates.

## Settings

All settings live in your `.env` file. Restart the app after changing them.

| Setting | Default | What it does |
|---|---|---|
| `OPENAI_API_KEY` | (empty) | Your OpenAI key. Required. |
| `OPENAI_MODEL` | `gpt-5.4-mini` | Which OpenAI model to use |
| `OPENAI_REASONING_EFFORT` | `medium` | How much the model "thinks": `none`, `low`, `medium`, `high`. More thinking is slower and costs a bit more. |
| `PORT` | `3000` | The port for the web page |

## Privacy

- Your prompts are sent to OpenAI to be split up. Nothing else is stored.
- Your key stays in `.env` on your computer. The web page never sees it.
- The app only listens on your own computer (`127.0.0.1`). Other devices on your network cannot open it.

## Troubleshooting

| You see | What to do |
|---|---|
| "No OpenAI key yet" banner | Create `.env` (step 2) and add your key (step 3). Then restart. |
| "OpenAI rejected the API key" | Check the key in `.env` for typos or extra spaces. |
| "Rate limit or ran out of credits" | Add credit to your OpenAI account, or wait a minute. |
| "Could not find model" | Your account may not have that model. Change `OPENAI_MODEL` in `.env`. |
| "Port 3000 is already in use" | Set `PORT=3001` in `.env` and open http://127.0.0.1:3001 instead. |
| `node` is not recognized | Install Node.js, then open a new terminal. |

---

## For tinkerers

**Run the tests** (they use a fake OpenAI server, so they need no key and cost nothing):

```
npm test
```

**Change how prompts are split:** edit `SYSTEM_PROMPT` in `server.js`.
**Rename a section or change its icon:** edit `SECTIONS` in `public/app.js`.

```
prompt-explainer/
├── server.js            ← web server, the OpenAI call, and the instructions sent to the AI
├── public/
│   ├── index.html       ← the page
│   ├── styles.css       ← the look (light and dark mode)
│   └── app.js           ← page behavior, section titles and icons
├── test/server.test.js  ← automated tests
├── docs/screenshot.png
├── .env.example         ← copy to .env and add your key
└── package.json
```

## License

[MIT No Attribution (MIT-0)](LICENSE). You are free to use, change, and share this, including your own changed versions. You do not need to give credit.

Want to make your own version? Click **Fork** on GitHub to get your own copy. Changes in your fork never affect this repo.
