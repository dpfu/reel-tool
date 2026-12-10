#!/bin/zsh
set -e
cd -- "${0:A:h}"
exec python3 serve.py "${1:-8791}"
