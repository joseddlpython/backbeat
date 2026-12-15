#!/bin/sh
# Uploads the source to the main branch and the built app to gh-pages, which GitHub Pages serves.
set -e
cd "$(dirname "$0")"
if [ -n "$(git status --porcelain)" ]; then
  echo "Commit your changes first." >&2
  exit 1
fi
python3 build.py
touch dist/.nojekyll # serve the files as they are

# Commit dist/ to gh-pages without touching the working folder.
GIT_INDEX_FILE="$(mktemp -d)/index"
export GIT_INDEX_FILE
git --git-dir="$PWD/.git" --work-tree="$PWD/dist" -C dist add --all --force .
tree=$(git write-tree)
unset GIT_INDEX_FILE
git fetch -q origin gh-pages:refs/remotes/origin/gh-pages 2>/dev/null || true
parent=$(git rev-parse -q --verify refs/remotes/origin/gh-pages || true)
commit=$(git commit-tree "$tree" ${parent:+-p "$parent"} -m "Publish $(git rev-parse --short HEAD)")
git push origin main "$commit:refs/heads/gh-pages"
echo "Published. The site updates in a minute or two."
