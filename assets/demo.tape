# OpenLTM demo: learn in one session, recall in the next.
# Re-record from the repo root:  vhs assets/demo.tape
# Needs vhs (github.com/charmbracelet/vhs), ttyd, ffmpeg and Bun.
# Uses a throwaway database in a temp dir, never your real store.

Output assets/demo.gif

Set Shell "bash"
Set FontFamily "JetBrains Mono"
Set FontSize 20
Set Width 1100
Set Height 300
Set Padding 24
Set Framerate 12
Set TypingSpeed 28ms
Set Theme { "name": "OpenLTM", "black": "#1E1B2E", "red": "#F87171", "green": "#4ADE80", "yellow": "#FACC15", "blue": "#818CF8", "magenta": "#C084FC", "cyan": "#67E8F9", "white": "#E5E7EB", "brightBlack": "#6B7280", "brightRed": "#FCA5A5", "brightGreen": "#86EFAC", "brightYellow": "#FDE68A", "brightBlue": "#A5B4FC", "brightMagenta": "#D8B4FE", "brightCyan": "#A5F3FC", "brightWhite": "#FFFFFF", "background": "#0E0B1F", "foreground": "#E5E7EB", "selection": "#3B3561", "cursor": "#A855F7" }

Hide
Type 'export DEMO="$(mktemp -d)" LTM_EMBED_PROVIDER=disabled; export LTM_DB_PATH="$DEMO/openltm.db" LTM_DATA_DIR="$DEMO" LTM_CONFIG_PATH="$DEMO/config.json"; echo "{}" > "$LTM_CONFIG_PATH"; cd "$DEMO"' Enter
Type 'bunx @rohirik/openltm-core --version >/dev/null 2>&1; export PS1="\[\e[38;5;141m\]❯\[\e[0m\] "; clear' Enter
Sleep 2s
Show

Type "# Session 1: the agent learns a decision" Enter
Sleep 400ms
Type 'bunx @rohirik/openltm-core memory learn --project acme \' Enter
Type '  --text "Staging deploys use the read-only token"' Enter
Sleep 2.5s

Hide
Type 'exec bash --norc' Enter
Sleep 300ms
Type 'clear' Enter
Sleep 300ms
Show
Type "# Session 2: a brand-new shell, nothing in context" Enter
Sleep 400ms
Type 'bunx @rohirik/openltm-core memory recall --project acme --query "staging token"' Enter
Sleep 4s

Hide
Type 'cd / && rm -rf "$DEMO"' Enter
