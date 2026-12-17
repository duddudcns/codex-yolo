#!/bin/bash
# Print the Codex models this account lists right now, one line per family: <family> <newest slug> [efforts] (older).
# Show this to the user when they ask which models exist or before they pick one.
node "$(dirname "$0")/pick-model.js" --list
