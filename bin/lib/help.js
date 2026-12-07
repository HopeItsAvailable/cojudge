import { isDesktopCli } from "./utils.js";

export function showHelp() {
  console.log(`
${isDesktopCli ? "Cojudge desktop CLI" : "Cojudge CLI — Offline-first LeetCode code judge & sync workflow"}

Usage:
  ${isDesktopCli ? "cojudge                        Show this help message" : "cojudge [options]              Start the server and open in browser"}
  cojudge <lc-id|slug> [file]    Open problem in VS Code + synced Cojudge UI/visualizer
  cojudge --id <number>          Resolve LeetCode # and open in VS Code + Cojudge UI
  cojudge --name <query>         Fuzzy-search by name and open in VS Code + Cojudge UI
  cojudge open <target> [file]   Open a problem (by LeetCode #, slug, or --name)
  cojudge start <slug> <file>    Open a specific problem or playground tab in browser
  cojudge [file]                 Run/open a standalone file in playground

Solving & Judging:
  cojudge init <target> --lang <lang> [--output <file>] [--workspace]
                                 Write starter code for a problem (java|python|cpp|rust|csharp|go|typescript|php)
  cojudge run <target> [file]    Run sample tests (auto-detects workspace file if omitted)
  cojudge run <file>             Run a standalone playground file
  cojudge submit <target> [file] Submit against official tests and mark solved on PASS
  cojudge push <target> [file]   Queue a local solution for on-demand LeetCode submission
  cojudge debug <jobId>          Inspect/control an active debug session (continue|step|stop|eval)

Browsing & Progress:
  cojudge list [filter]          List problems with LeetCode #, solved ✅, slug & difficulty
                                 Filters: solved, unsolved, easy, medium, hard, blind75, nc150, <query>
  cojudge search <keyword>       Search titles, slugs, and problem statements
  cojudge mark <target>          Mark a problem as solved (syncs ~/.cojudge/progress.json + UI)
  cojudge unmark <target>        Unmark a problem as solved

Content & Plugins:
  cojudge plugin <cmd>           Manage problem packs (list|search|install|uninstall|enable|disable|upgrade)
  cojudge sync [--reset <id>]    Show or reset modified content in ~/cojudge

Server & Misc:
  -p, --port <number>            Server port (default: 5375)
  -s, --status                   Show whether the server is running
  -l, --logs                     Stream server logs
  -k, --kill                     Stop local server
  -r, --restart                  Restart local server
  -v, --version | version        Show installed version
  -u, --update  | update         ${isDesktopCli ? "Check GitHub Releases for a newer desktop app" : "Update cojudge to the latest version"}
  -h, --help                     Show this help message

Examples:
  cojudge 424                                   # Open LeetCode #424 in VS Code + visualizer
  cojudge --id 424 --lang python                # Initialize/open #424 in Python
  cojudge --name "repeating char"               # Fuzzy-match and open #424
  cojudge run 424                               # Run sample tests using ~/dev/leetcode/424_*.py
  cojudge submit 424                            # Judge against official tests & update progress
  cojudge push 424                              # Queue #424 for 1-click LeetCode extension push
  cojudge list unsolved                         # Show unsolved problems with LeetCode #s
  cojudge mark 424                              # Mark #424 as solved

Paths & Environment:
  Workspace: ~/dev/leetcode          (override: COJUDGE_WORKSPACE_DIR)
  Progress:  ~/.cojudge/progress.json (override: COJUDGE_PROGRESS_FILE / COJUDGE_STATE_DIR)
  Content:   ~/cojudge               (override: COJUDGE_CONTENT_DIR)
`);
}
