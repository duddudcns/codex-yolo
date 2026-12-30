#!/bin/bash
# Run one Codex task with NO sandbox and NO approval prompts (--yolo); everything it prints goes to a log.
# usage: codex_job="<name>" run.sh <prompt-file> <log-file> [model] [effort] [workdir]
#   model  default: the newest listed gpt-*-sol; a family (sol, astra, luna, terra) means its newest version,
#          an exact slug (gpt-6.2-sol) pins it. effort default medium. Both are checked against ~/.codex/models_cache.json.
#   workdir default: the current directory
# Start with the Bash tool's run_in_background. Codex has the user's full access (ssh keys, any folder, network),
# so the PROMPT must state what it may touch.
set -u
# The task panel shows a background job by the start of its command: callers start it as codex_job="<name>" bash run.sh ...
if [ -z "${codex_job:-}" ]; then
  echo 'run.sh: set a job name first: codex_job="<what this job does>" bash run.sh <prompt> <log> ...' >&2
  exit 2
fi
prompt="${1:?prompt file}"
log="${2:?log file}"
# pick-model.js turns a family into its newest slug and rejects an effort the model doesn't support.
picked="$(node "$(dirname "$0")/pick-model.js" "${3:-}" "${4:-}")" || exit 2
model="${picked% *}"
effort="${picked##* }"
dir="${5:-$PWD}"
# --disable hooks: global ~/.codex hooks otherwise block big reads and flood the log with 'hook:' lines
codex exec --yolo --disable hooks -m "$model" -c "model_reasoning_effort=\"$effort\"" -C "$dir" - < "$prompt" > "$log" 2>&1
code=$?
echo "exit=$code log=$log"
grep -v '^hook:' "$log" | tail -40
exit "$code"
