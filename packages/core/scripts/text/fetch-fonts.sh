#!/bin/sh
# Downloads the source fonts from their official release pages, checks the
# archive hashes and unpacks the faces the font build uses into
# fonts/.cache/src/. Nothing here is committed: fonts/.cache is gitignored.
#
#   sh scripts/text/fetch-fonts.sh        (from packages/core)
#
# Inter 4.1          https://github.com/rsms/inter/releases/tag/v4.1
# Noto Sans Arabic   https://github.com/notofonts/arabic/releases/tag/NotoSansArabic-v2.013
# Fustat 1.010       https://github.com/Kief-Type-Foundry/Fustat/releases/tag/v1.010
# All three are SIL Open Font License 1.1, with no Reserved Font Name.
set -eu
here="$(cd "$(dirname "$0")/../.." && pwd)"
cache="$here/fonts/.cache"
src="$cache/src"
mkdir -p "$src"

INTER_URL=https://github.com/rsms/inter/releases/download/v4.1/Inter-4.1.zip
INTER_SHA=9883fdd4a49d4fb66bd8177ba6625ef9a64aa45899767dde3d36aa425756b11e
NOTO_URL=https://github.com/notofonts/arabic/releases/download/NotoSansArabic-v2.013/NotoSansArabic-v2.013.zip
NOTO_SHA=1301aceaea84c501cf2e6dcfb3182e2328c8eae5725817fcb239672bda7154f1
FUSTAT_URL=https://github.com/Kief-Type-Foundry/Fustat/releases/download/v1.010/Fustat-v1.010.zip
FUSTAT_SHA=f2b2d89a7851fc4ef4377657a20cc60d32ff8c4bc587632a7e9620cebd2cbcb3

fetch() {
  # $1 url, $2 file, $3 sha256; keeps a verified download between runs
  if [ -f "$2" ] && echo "$3  $2" | shasum -a 256 -c - >/dev/null 2>&1; then
    return
  fi
  curl -sSL -o "$2" "$1"
  echo "$3  $2" | shasum -a 256 -c -
}

fetch "$INTER_URL" "$cache/Inter-4.1.zip" "$INTER_SHA"
fetch "$NOTO_URL" "$cache/NotoSansArabic-v2.013.zip" "$NOTO_SHA"
fetch "$FUSTAT_URL" "$cache/Fustat-v1.010.zip" "$FUSTAT_SHA"

unzip -q -o -j "$cache/Inter-4.1.zip" \
  extras/ttf/Inter-Regular.ttf extras/ttf/Inter-Medium.ttf \
  extras/ttf/Inter-SemiBold.ttf extras/ttf/Inter-Bold.ttf \
  extras/ttf/Inter-Italic.ttf LICENSE.txt -d "$src"
mv "$src/LICENSE.txt" "$src/Inter-OFL.txt"

unzip -q -o -j "$cache/NotoSansArabic-v2.013.zip" \
  NotoSansArabic/unhinted/ttf/NotoSansArabic-Regular.ttf \
  NotoSansArabic/unhinted/ttf/NotoSansArabic-Medium.ttf \
  NotoSansArabic/unhinted/ttf/NotoSansArabic-SemiBold.ttf \
  NotoSansArabic/unhinted/ttf/NotoSansArabic-Bold.ttf OFL.txt -d "$src"
mv "$src/OFL.txt" "$src/NotoSansArabic-OFL.txt"

# Fustat ships one variable font (weights 200 to 800) with Latin and Arabic;
# scripts/text/instance-fonts.ts makes the static faces from it.
unzip -q -o -j "$cache/Fustat-v1.010.zip" \
  'Fustat-v1.010/fonts/variable/Fustat[[]wght].ttf' Fustat-v1.010/OFL.txt -d "$src"
mv "$src/Fustat[wght].ttf" "$src/Fustat-Variable.ttf"
mv "$src/OFL.txt" "$src/Fustat-OFL.txt"

echo "source fonts ready in $src"
