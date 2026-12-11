<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="src-tauri/icons/Square71x71Logo-white.png">
    <img src="src-tauri/icons/Square71x71Logo.png" alt="Cojudge" width="71">
  </picture>
</p>

<h1 align="center">Cojudge</h1>

<p align="center"><b>151 built-in problems · installable problem packs · 8 languages · offline</b></p>

<p align="center">Practice coding interviews with a local judge. No AI assistant, no discussion forum, no internet. Just you, the problem and the judge.</p>

<p align="center">
  <a href="https://github.com/cojudge/cojudge/actions/workflows/test.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/cojudge/cojudge/test.yml?branch=main&label=CI&style=flat-square"></a>
  <a href="https://github.com/cojudge/cojudge/releases"><img alt="GitHub Release" src="https://img.shields.io/github/v/release/cojudge/cojudge?include_prereleases&style=flat-square"></a>
  <a href="https://opensource.org/licenses/MIT"><img alt="License: MIT" src="https://img.shields.io/github/license/cojudge/cojudge?style=flat-square"></a>
  <a href="https://github.com/cojudge/cojudge"><img alt="GitHub Stars" src="https://img.shields.io/github/stars/cojudge/cojudge?style=flat-square"></a>
</p>


<p align="center">
  <img src="screenshots/ide.gif" alt="Cojudge editor and visualizer demo" width="900">
</p>

<p align="center"><a href="https://cojudge.cloud"><b>Try the demo at cojudge.cloud</b></a> · <a href="#install">Install</a> · <a href="#features">Features</a> · <a href="#highlights">Highlights</a></p>

## Why Cojudge

- **Honest practice.** Nothing to reach for when a problem gets hard: no AI, no hints tab, no solutions forum (until you open the reference solution yourself).
- **Works anywhere.** On a plane, on a train, on a locked-down network, or with Wi-Fi off on purpose. Everything runs on your machine.
- **A real judge.** 151 built-in problems (plus more from [problem packs](https://github.com/cojudge/plugins)) with sample tests, hidden tests and reference solutions, judged in Docker sandboxes, with a step debugger and a visualizer. All problems are tested for all programming languages we support
- **Free and open source.** MIT-licensed. Your code and progress stay local.


## Features

<table>
<tr>
<td width="40%" valign="middle">
<h3>Problem view</h3>
Statement, examples and hints on the left; an editor for 8 languages on the right. Run the sample tests or submit against the hidden ones, judged in a Docker sandbox on your machine.
</td>
<td width="60%">
<img src="screenshots/problem.png" alt="Problem view" width="100%" />
</td>
</tr>
<tr>
<td width="40%" valign="middle">
<h3>Debugger</h3>
Step through your solution line by line in any of the 8 languages, with a data-structure visualizer.
</td>
<td width="60%">
<img src="screenshots/debugger.png" alt="Debugger" width="100%" />
</td>
</tr>
<tr>
<td width="40%" valign="middle">
<h3>CLI</h3>
Prefer your own editor? <code>cojudge init</code> writes the starter code; <code>cojudge run</code> and <code>cojudge submit</code> judge it from the terminal.
</td>
<td width="60%">
<img src="screenshots/cli.png" alt="cojudge CLI" width="100%" />
</td>
</tr>
<tr>
<td width="40%" valign="middle">
<h3>Progress tracker</h3>
Courses grouped by pattern, with solved counts per category, bookmarks and search across problem titles and statements.
</td>
<td width="60%">
<img src="screenshots/progresstracker.png" alt="Progress tracker" width="100%" />
</td>
</tr>
<tr>
<td width="40%" valign="middle">
<h3>Problem packs (plugins)</h3>
Add problems and courses from any GitHub repo, public or private: <code>cojudge plugin install leetcode-1000</code>, or one click on the Plugins page. Enable, disable, upgrade or remove packs at any time; installed packs work offline. <a href="https://github.com/cojudge/plugins#create-your-own-problem-set">Create your own</a>
</td>
<td width="60%">
<img src="screenshots/plugins.jpg" alt="Plugins page" width="100%" />
</td>
</tr>
</table>


## Install

macOS / Linux
```sh
curl -fsSL https://raw.githubusercontent.com/cojudge/cojudge/main/install-desktop.sh | sh
```

Windows (PowerShell)
```powershell
irm https://raw.githubusercontent.com/cojudge/cojudge/main/install-desktop.ps1 | iex
```

You also need [Docker](https://docs.docker.com/get-docker/) running to judge code. Browsing problems works without it. Don't have Docker? Try [cojudge.cloud](https://cojudge.cloud) first. More options (CLI-only, from source, containerized) are in [Quickstart](#quickstart).

## Highlights

- **151 built-in problems** in two courses (Blind 75, NeetCode 150), each with sample tests, hidden tests and a reference solution
- **Problem packs (plugins)**: add more problems and courses from any GitHub repo, public or private, with `cojudge plugin` or the in-app Plugins page. Official packs: [Basic 50](https://github.com/cojudge/basic-50) for beginners, [NeetCode 250](https://github.com/cojudge/neetcode-250) and the 950-problem [LeetCode 1000](https://github.com/cojudge/leetcode-1000). Installed packs work offline. [Browse packs or create your own](https://github.com/cojudge/plugins)
- **8 languages for every problem**: Java, C++, Python, TypeScript, Rust, C#, Go and PHP
- **Debugger** for all 8 languages, plus a data-structure visualizer
- **Custom test cases**: add your own inputs and compare the expected output with yours
- **Dynamic judging**: each problem can use custom `isCorrect(output)` logic, so any valid answer passes, not just one exact string
- **Docker sandboxes**: consistent, isolated runs on every machine
- **Desktop app and CLI**: native app for macOS, Windows and Linux, plus `cojudge init / run / submit` from your own editor
- **Code playground**: run snippets in any of the 8 languages without a problem
- **Progress tracking** and browser-like tabs for your solutions, stored locally
- **Optional cloud sync** through Google sign-in; local storage stays the source of truth offline
- **Extensible**: add problems by dropping folders into `~/cojudge/problems/`, or publish your own pack as a GitHub repo

*Cojudge is a practice judge with a curated set of tests, not a replacement for a full online judge. Practice offline, then run a full submission online when you're ready.*

## Requirements

- Node.js (v18+) and npm for CLI or source installs; desktop releases bundle Node.js
- Docker (installed and running, only required while judging)

## Quickstart

### 1. Installation

#### Desktop app
Desktop builds bundle Node.js; Docker is only required when running, submitting, or debugging code. After installing the app, open the homepage menu and choose **CLI** to put `cojudge` on your PATH (no separate Node.js install).

- **macOS / Linux** (recommended, no Gatekeeper `xattr` needed):
  ```bash
  curl -fsSL https://raw.githubusercontent.com/cojudge/cojudge/main/install-desktop.sh | sh
  ```
  On Linux, this installs the `.AppImage` to `~/.local/bin/cojudge-desktop` by default (set `COJUDGE_LINUX_FORMAT=deb` or `rpm` to install system packages instead).
- **Windows** (PowerShell):
  ```powershell
  irm https://raw.githubusercontent.com/cojudge/cojudge/main/install-desktop.ps1 | iex
  ```
- **Alternatives / manual downloads**:
  - **Windows** (winget):
    ```powershell
    winget install -e --id Cojudge.Cojudge
    ```
    Update with `winget upgrade Cojudge.Cojudge`.
  - **Manual installers**: `.dmg`, `-setup.exe`, `.deb`, `.rpm`, and `.AppImage` are also attached to [GitHub Releases](https://github.com/cojudge/cojudge/releases). On macOS, browser-downloaded `.dmg`s are ad-hoc signed and require `xattr -dr com.apple.quarantine /Applications/Cojudge.app` after dragging to `/Applications`.

#### CLI
If you are not using the desktop app, the easiest way to install the `cojudge` CLI without dealing with NPM permission issues is to run our install script:

#### Mac / Linux
```bash
git clone https://github.com/cojudge/cojudge
cd cojudge
./install.sh
source ~/.zshrc # or ~/.bashrc, depending on your shell
```

#### Windows Powershell
```powershell
git clone https://github.com/cojudge/cojudge
cd cojudge
./install.ps1
. $PROFILE
```

This will install dependencies, build the app, and add a `cojudge` alias to your shell configuration.

### 2. Usage
Open the installed desktop app, or run `cojudge` to start the server and open it in your browser:
```bash
cojudge
```

### CLI Commands
| Command | Description |
| --- | --- |
| `cojudge` | Start server & open browser |
| `cojudge <lc-id\|slug> [file]` | Resolve LeetCode `#` or slug, open local file in VS Code + synced Cojudge UI/visualizer |
| `cojudge --id <number> [--lang L]` | Open problem by LeetCode number (e.g. `cojudge --id 424`) using bundled offline ID map |
| `cojudge --name <query> [--lang L]` | Fuzzy-search problem name and open in VS Code + Cojudge UI |
| `cojudge open <target> [file]` | Open a problem by LeetCode `#`, slug, or `--name` |
| `cojudge init <target> --lang <lang> [--output <filename>] [--workspace]` | Initialize starter code (supports LeetCode `#`, `--id`, `--name`, or slug) |
| `cojudge run <target> [file]` | Run sample tests (auto-detects `~/dev/leetcode/<lc_id>_<slug>.*` when file is omitted) |
| `cojudge submit <target> [file]` | Submit against official tests & sync solved state to `~/.cojudge/progress.json` |
| `cojudge push <target> [file]` | Queue a local solution for on-demand LeetCode submission via the browser extension |
| `cojudge run <file>` | Run a playground file from CLI (requires running Docker) |
| `cojudge list [filter]` | List problems with LeetCode `#`, `✅`, slug, and difficulty (`solved`, `unsolved`, `easy`, `medium`, `hard`, `blind75`, `nc150`, or query) |
| `cojudge plugin search [keyword]` | Browse the problem-pack catalog |
| `cojudge plugin install <id\|owner/repo>` | Install a problem pack (catalog id, GitHub repo, URL or local folder) |
| `cojudge plugin list` | List installed packs |
| `cojudge plugin enable\|disable <id>` | Show or hide a pack without removing it |
| `cojudge plugin upgrade [id]` | Update packs from their source |
| `cojudge plugin uninstall <id>` | Remove a pack (your progress is kept) |
| `cojudge mark <target>` | Mark a problem as solved (accepts LeetCode `#`, `--id`, `--name`, or slug; syncs UI + `~/.cojudge/progress.json`) |
| `cojudge unmark <target>` | Unmark a problem as solved |
| `cojudge -p, --port <port>` | Start server on specific port (default 5375) |
| `cojudge -s, --status` | Check if server (local or Docker container) is running |
| `cojudge -u, --update` | Update to latest version (git pull, or check GitHub Releases in the desktop CLI) |
| `cojudge update` | Same as `--update` |
| `cojudge -l, --logs` | Stream the server logs |
| `cojudge -k, --kill` | Stop the server |
| `cojudge -v, --version` | Show current version & age |
| `cojudge version` | Same as `--version` |
| `cojudge -h, --help` | Show help message |

**Note:** You can browse problems and organize solutions without Docker. Docker is only required when you actually want to `Run` or `Submit` code, either from the web UI or CLI.

### Manual Global Installation (If you prefer)
If you'd rather install it globally via NPM and have the necessary permissions:
```bash
npm install -g .
```

### Troubleshooting Installation (Permission Denied)

If you encounter an `EACCES` error when running `npm install -g .` (especially on macOS with Homebrew), it's likely because your user doesn't have permissions to write to the global `node_modules` folder.

You can fix this by either:
1. **Using sudo** (not recommended but fast):
   ```bash
   sudo npm install -g .
   ```
2. **Fixing npm permissions** (recommended): Follow the [official npm guide](https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally) to change npm's default directory.
3. **Using the install script** (easiest): Use `./install.sh` as described in the Quickstart section.

## Alternative: Manual Run
If you don't want to install the CLI:
```bash
chmod +x run.sh
./run.sh
```
This starts the app at: http://localhost:5375.

## Running with Docker (Containerized)

Run Cojudge locally in a container on `http://localhost:5375` with your local solutions (`~/dev/leetcode`) and persistent progress/state (`~/.cojudge`) bind-mounted outside the container:

### Option A: Docker Compose (recommended)
```bash
mkdir -p ~/dev/leetcode ~/.cojudge
docker compose up -d --build
```
The image ships with the built-in 151 problems (Blind 75 & NeetCode 150) plus the bundled offline LeetCode ID map (`data/leetcode-id-map.json`). Extra packs like `leetcode-1000` remain installable on demand and persist in `~/.cojudge/content`.

Override defaults via environment variables if desired:
```bash
COJUDGE_PORT=5375 COJUDGE_WORKSPACE=~/dev/leetcode COJUDGE_STATE=~/.cojudge docker compose up -d
```

### Option B: `docker.sh`
```bash
chmod +x docker.sh
./docker.sh
```
This builds `cojudge` and runs it with `/var/run/docker.sock`, `${COJUDGE_WORKSPACE:-~/dev/leetcode}:/workspace`, and `${COJUDGE_STATE:-~/.cojudge}:/state` mounted.

### Thin Host CLI Shim (VS Code + Live Visualizer Sync, No Host Node Required)
When running Cojudge in Docker, link `scripts/cojudge-shim` onto your host `PATH`:
```bash
ln -sf "$(pwd)/scripts/cojudge-shim" ~/.local/bin/cojudge
```
Then use the full CLI workflow directly from your host terminal or VS Code:
```bash
cojudge 424                        # Initializes ~/dev/leetcode/424_longest-repeating-character-replacement.py, opens VS Code + synced Cojudge visualizer
cojudge --name "repeating char"    # Fuzzy-match by name
cojudge run 424                    # Run sample tests against localhost:5375
cojudge submit 424                 # Submit against official tests & update ~/.cojudge/progress.json
cojudge push 424                   # Queue solution for 1-click LeetCode push via the extension
cojudge list unsolved              # Show unsolved problems with LeetCode #s and difficulties
```
Saving edits in VS Code automatically syncs the open problem tab in the Cojudge UI/visualizer.

### Unified Progress & Multi-Format Import
CLI commands (`mark`, `unmark`, `submit`), the browser UI, and the sync extension all share `~/.cojudge/progress.json` via `/api/progress` as the single source of truth (with graceful `localStorage` fallback when offline).

The homepage **Import** button accepts:
- Full Cojudge export JSON backups
- `{ "user-checkboxes": { "two-sum": true } }`
- `{ "solvedSlugs": ["two-sum", "longest-repeating-character-replacement"] }`
- Plain `.txt` newline-separated lists of problem slugs or LeetCode numbers

## Two-Way LeetCode Sync Extension (Brave / Chrome MV3)

Use your already-logged-in `leetcode.com` browser session on click — **zero manual cookie pasting** — to keep solved progress and solutions synced between macOS and Windows via LeetCode:

1. Start Cojudge locally (`docker compose up -d` or `cojudge`), reachable at `http://localhost:5375`.
2. Open `chrome://extensions` (or `brave://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the [`extension/`](extension/) folder in this repository.
4. Make sure you are signed into `https://leetcode.com` in the same browser.
5. Click the **Cojudge Sync** extension icon:
   - **Pull Solved & Code:** fetches your solved checkmarks and latest accepted submissions from LeetCode and posts them to `http://localhost:5375/api/leetcode-sync/pull` (updating `~/.cojudge/progress.json` and writing `~/dev/leetcode/<lc_id>_<slug>.<ext>` without clobbering newer local edits unless checked).
   - **Push to LeetCode:** lists solutions queued via `cojudge push <id|slug>` (plus workspace files) from `http://localhost:5375/api/leetcode-sync/push-candidates` with clickable links to each problem on `leetcode.com`, submits them on demand to LeetCode, and reports live submission verdicts (`Accepted`, runtime, memory) back to the popup. Use **Clear Pushed** to remove already-pushed and synced items from the popup list while keeping queued and unpushed solutions (cleared workspace items reappear if modified later).

## Desktop Apps

Cojudge can also run as a native Tauri application on macOS, Windows, and Linux. The application bundles its Node.js backend, problems, and courses, so users do not need to install Node.js. Docker is still required when running or debugging code.

See [`docs/DESKTOP.md`](docs/DESKTOP.md) for development, DMG, signing, and notarization instructions.

## Development

1) Add $USER to docker group (if using Docker)
```bash
sudo usermod -aG docker "$USER"
newgrp docker
```

2) Install dependencies
```bash
npm install
```
3) Start the app (dev)
```bash
npm run dev
```

## Problem packs (plugins)

Cojudge ships 151 problems (Blind 75 and NeetCode 150). Packs add more problems and courses:

```bash
cojudge plugin search                  # browse the catalog
cojudge plugin install basic-50        # 50 beginner problems: if/else, loops, arrays, strings, recursion
cojudge plugin install neetcode-250    # NeetCode 150 plus 100 more
cojudge plugin install leetcode-1000   # 950-problem archive grouped by pattern
cojudge plugin install owner/repo      # any GitHub repo, including private ones (after `gh auth login` or with GH_TOKEN)
```

You can also use the **Plugins** page (plug icon next to the Playground button) to browse, install, enable, disable or remove packs. Packs are downloaded once and then work offline. Packs can't clobber each other: problems with the same slug in different packs are kept apart.

**Create your own problem set**, public or private: follow the step-by-step guide in [`cojudge/plugins`](https://github.com/cojudge/plugins#create-your-own-problem-set). It covers the folder layout, testing locally, publishing on GitHub, private repos, and getting listed in the catalog. The full reference is [`docs/PLUGINS.md`](docs/PLUGINS.md).

## Add a problem

Local content lives in `~/cojudge` (auto-seeded from the repo's bundled `problems/` + `courses/` on first start; your copy overrides bundled content — edit / add / delete files there, changes apply immediately). Unedited copies auto-update when Cojudge ships fixes; your edits are never overwritten (reset stale "Modified" items in Manage Problems or via `cojudge sync --reset <id>`). Override the location with `COJUDGE_CONTENT_DIR`.

See [`docs/ADD_PROBLEMS.md`](docs/ADD_PROBLEMS.md) for a comprehensive guide covering:

- Required files (`statement.md`, `metadata.json`, `official-tests.json`, `Marker.java`)
- Standard function-based problems vs class-based design problems
- Supported parameter/output types
- Starter code conventions for all languages
- How to write `Marker.java` with the reference solution and `isCorrect` validator
- Registration in `~/cojudge/courses/blind75/courseinfo.json`
- Verification checklist (`cojudge init`/`run`/`submit`)

Refer to `~/cojudge/problems/two-sum` (seeded from `problems/two-sum`) for a minimal example. To share a set of problems with others, package them as a [problem pack](https://github.com/cojudge/plugins#create-your-own-problem-set).

#### Note on problems

Some test cases and reference marker solutions were AI‑assisted and human‑reviewed. Issues may remain—please open an issue or PR if you spot anything.

## Add a programming language

This is a more complicated process but it is definitely doable.

1. For starter you need to create a new class that extends class `ProgramRunner.ts` (e.g. `JavascriptRunner.ts`) and implement your own `abstract compile()` and `abstract run()`. It's expected that all runtimes will be executed via [Dockerode](https://github.com/apocas/dockerode)

2. Implement all the `displayOutput({inputType})` and `to_{inputType}()` methods on your custom utilitiy class (e.g. `javascriptUtil.ts`)

3. Add your new languages on `api/image/pull` and `api/image/status`

4. Add `starterCode` to the problem you like to solve in your language. Just the starter code is needed for existing problems. No need for solution in the new language. Our codebase will handle the rest.

5. Update `type ProgrammingLanguage = 'java' | 'python' | 'cpp' | 'your_new_lang'` on `util.ts`;

6. Add a new `<option>` on the UI for the new language in `#language-select`

7. Create a new class that extends `PlaygroundRunner` (e.g. `PlaygroundJavascriptRunner`) in `src/lib/runners/PlaygroundRunners.ts` and add the instantiation logic in `src/routes/api/playground/run/+server.ts`.

Refer to `javaUtil.ts`, `JavaRunner.ts` and `problems/two-sum` (runtime copy: `~/cojudge/problems/two-sum`) for a detailed example.

## Troubleshooting

### Error Connecting to Docker on macOS with Colima

Some Docker environments on macOS (like Colima) use a non-default Docker socket path. If the application has trouble connecting to Docker, you can specify the path manually by setting the `HOST_DOCKER_SOCKET` environment variable.

**Example:**
```bash
# Find your socket path by running `colima status`
HOST_DOCKER_SOCKET="/Users/your-user/.colima/default/docker.sock" ./docker.sh
```

### Docker Not Found on macOS with Orbstack

If you're using [Orbstack](https://orbstack.dev) instead of Docker Desktop, you may need to set the `DOCKER_HOST` environment variable so the app can locate the Docker socket:

```bash
export DOCKER_HOST="unix://$HOME/.orbstack/run/docker.sock"
```

Add this line to your `~/.zshrc` (or `~/.bashrc`) to make it permanent:

## Contact

Feel free to use the [Issue page](https://github.com/cojudge/cojudge/issues) or [Discussion page](https://github.com/cojudge/cojudge/discussions) for any issues, feedback, comments, feature requests, or anything else related to cojudge.
