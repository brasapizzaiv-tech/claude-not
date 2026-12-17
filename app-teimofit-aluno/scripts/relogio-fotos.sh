#!/bin/bash
# As telas do app do relógio no simulador, uma foto por caso e por tamanho
# (17/12/2026). Serve para ver texto cortado sem mandar versão para a Apple:
# não assina, não usa segredo e não envia nada. Roda num Mac (no CI,
# .github/workflows/app-teimofit-relogio-fotos.yml).
#   scripts/relogio-fotos.sh <pasta das fotos>
set -euo pipefail
cd "$(dirname "$0")/.."
SAIDA="${1:-fotos}"
mkdir -p "$SAIDA"
APP="${RUNNER_TEMP:-/tmp}/RelogioFotos.app"
ID=br.com.teimofit.fotos
rm -rf "$APP"; mkdir -p "$APP"

# Três arquivos e um Info.plist: não precisa do projeto do Xcode.
xcrun --sdk watchsimulator swiftc -parse-as-library -swift-version 5 -D FOTOS \
  -target "$(uname -m)-apple-watchos10.0-simulator" \
  ios/App/Relogio/RelogioApp.swift ios/App/Relogio/Treino.swift ios/App/Relogio/Ordem.swift \
  -o "$APP/RelogioFotos"
cat > "$APP/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>RelogioFotos</string>
<key>CFBundleIdentifier</key><string>$ID</string>
<key>CFBundleName</key><string>TeimoFit</string>
<key>CFBundleDevelopmentRegion</key><string>pt-BR</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleSupportedPlatforms</key><array><string>WatchSimulator</string></array>
<key>MinimumOSVersion</key><string>10.0</string>
<key>UIDeviceFamily</key><array><integer>4</integer></array>
<key>WKApplication</key><true/>
<key>WKWatchOnly</key><true/>
</dict></plist>
P
codesign --force --sign - "$APP"

SISTEMA="$(xcrun simctl list runtimes available | grep -i watchos | tail -1 | grep -o 'com.apple.CoreSimulator.SimRuntime.watchOS[-0-9]*')"
echo "sistema: $SISTEMA"
for TAMANHO in 40mm 41mm 44mm 45mm 46mm 49mm; do
  # O modelo mais novo desse tamanho que o sistema aceita.
  APARELHO=""
  for TIPO in $(xcrun simctl list devicetypes | grep -i "watch" | grep "$TAMANHO" | grep -o 'com.apple.CoreSimulator.SimDeviceType[^)]*' | tail -r); do
    R="$(xcrun simctl create "fotos-$TAMANHO" "$TIPO" "$SISTEMA" 2>&1 || true)"
    if [[ "$R" =~ ^[0-9A-F-]{36}$ ]]; then APARELHO="$R"; echo "$TAMANHO: $TIPO"; break; fi
  done
  [ -n "$APARELHO" ] || { echo "sem simulador de $TAMANHO"; continue; }
  xcrun simctl boot "$APARELHO"
  xcrun simctl bootstatus "$APARELHO" -b > /dev/null
  xcrun simctl install "$APARELHO" "$APP"
  for CASO in descanso comprido puxada troca troca-acessorio lista; do
    xcrun simctl terminate "$APARELHO" "$ID" 2>/dev/null || true
    SIMCTL_CHILD_FOTO="$CASO" xcrun simctl launch "$APARELHO" "$ID" > /dev/null
    sleep 6
    xcrun simctl io "$APARELHO" screenshot "$SAIDA/$TAMANHO-$CASO.png" > /dev/null 2>&1
    echo "ok $TAMANHO $CASO"
  done
  xcrun simctl shutdown "$APARELHO"
  xcrun simctl delete "$APARELHO"
done
