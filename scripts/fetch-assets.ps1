# Tải asset từ các repo GitHub public về .tmp-assets (chạy 1 lần khi phát triển)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$tmp = Join-Path $root '.tmp-assets'
New-Item -ItemType Directory -Force $tmp | Out-Null

function Get-Raw($repo, $branch, $path, $out) {
  $enc = (($path -split '/') | ForEach-Object { [uri]::EscapeDataString($_) }) -join '/'
  $url = "https://raw.githubusercontent.com/$repo/$branch/$enc"
  $dest = Join-Path $tmp $out
  New-Item -ItemType Directory -Force (Split-Path -Parent $dest) | Out-Null
  curl.exe -sSfL -m 60 -o $dest $url
  if ($LASTEXITCODE -ne 0) { throw "Download failed: $url" }
  Write-Host ("{0,-50} {1,7} KB" -f $out, [math]::Round((Get-Item $dest).Length / 1KB, 1))
}

# --- Kenney City Builder starter kit (CC0 assets) ---
foreach ($f in 'building-small-a', 'building-small-b', 'building-small-c', 'building-small-d', 'grass-trees', 'grass-trees-tall', 'pavement-fountain') {
  Get-Raw 'KenneyNL/Starter-Kit-City-Builder' 'main' "models/$f.glb" "citykit/$f.glb"
}
foreach ($f in 'placement-a', 'placement-b', 'removal-a', 'toggle', 'rotate') {
  Get-Raw 'KenneyNL/Starter-Kit-City-Builder' 'main' "sounds/$f.ogg" "sounds/$f.ogg"
}
# --- Kenney 3D Platformer starter kit ---
Get-Raw 'KenneyNL/Starter-Kit-3D-Platformer' 'main' 'models/coin.glb' 'platformer/coin.glb'
foreach ($f in 'coin', 'jump', 'land', 'break') {
  Get-Raw 'KenneyNL/Starter-Kit-3D-Platformer' 'main' "sounds/$f.ogg" "sounds/$f.ogg"
}
# --- Kenney mirror (shorepine/kenney): commercial buildings & cars ---
foreach ($f in 'low-detail-building-a', 'low-detail-building-h', 'building-skyscraper-e', 'building-skyscraper-a') {
  Get-Raw 'shorepine/kenney' 'main' "3d/city-commercial/$f.glb" "commercial/$f.glb"
}
Get-Raw 'shorepine/kenney' 'main' '3d/city-commercial/Textures/colormap.png' 'commercial/Textures/colormap.png'
foreach ($f in 'taxi', 'police', 'race', 'suv') {
  Get-Raw 'shorepine/kenney' 'main' "3d/car/$f.glb" "car/$f.glb"
}
Get-Raw 'shorepine/kenney' 'main' '3d/car/Textures/colormap.png' 'car/Textures/colormap.png'
Get-Raw 'shorepine/kenney' 'main' 'LICENSE.txt' 'kenney-LICENSE.txt'

# --- Flag icons (MIT) ---
foreach ($c in 'vn', 'th', 'sg', 'kr', 'au', 'ae', 'it', 'de', 'fr', 'gb', 'jp', 'us') {
  Get-Raw 'lipis/flag-icons' 'main' "flags/4x3/$c.svg" "flags/$c.svg"
}
Get-Raw 'lipis/flag-icons' 'main' 'LICENSE' 'flag-icons-LICENSE.txt'

# --- Fluent Emoji 3D (MIT) ---
$emoji = @(
  'Airplane/3D/airplane_3d.png', 'Automobile/3D/automobile_3d.png', 'Chequered flag/3D/chequered_flag_3d.png',
  'Clapping hands/Default/3D/clapping_hands_3d_default.png', 'Crown/3D/crown_3d.png', 'Droplet/3D/droplet_3d.png',
  'Face screaming in fear/3D/face_screaming_in_fear_3d.png', 'Face with tears of joy/3D/face_with_tears_of_joy_3d.png',
  'Fire/3D/fire_3d.png', 'Game die/3D/game_die_3d.png', 'Gem stone/3D/gem_stone_3d.png', 'Grinning face/3D/grinning_face_3d.png',
  'High voltage/3D/high_voltage_3d.png', 'Hourglass not done/3D/hourglass_not_done_3d.png', 'Key/3D/key_3d.png',
  'Loudly crying face/3D/loudly_crying_face_3d.png', 'Money bag/3D/money_bag_3d.png', 'Party popper/3D/party_popper_3d.png',
  'Police car light/3D/police_car_light_3d.png', 'Red heart/3D/red_heart_3d.png', 'Red question mark/3D/red_question_mark_3d.png',
  'Smiling face with horns/3D/smiling_face_with_horns_3d.png', 'Smiling face with sunglasses/3D/smiling_face_with_sunglasses_3d.png',
  'Station/3D/station_3d.png', 'Thinking face/3D/thinking_face_3d.png', 'Thumbs up/Default/3D/thumbs_up_3d_default.png',
  'Wrapped gift/3D/wrapped_gift_3d.png', 'Handshake/Default/3D/handshake_3d_default.png'
)
foreach ($e in $emoji) {
  $name = ($e -split '/')[-1] -replace '_3d(_default)?\.png$', '.png'
  try { Get-Raw 'microsoft/fluentui-emoji' 'main' "assets/$e" "emoji/$name" } catch { Write-Warning $_ }
}
Get-Raw 'microsoft/fluentui-emoji' 'main' 'LICENSE' 'fluentui-emoji-LICENSE.txt'
Write-Host 'DONE'
