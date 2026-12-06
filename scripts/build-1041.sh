#!/bin/sh
# Turn 1041uuu's GIFs (used with the artist's permission) into grid spritesheets
# for the sprite engine. Source GIFs live in assets-src/1041uuu/ (not committed).
# usage: sh scripts/build-1041.sh
set -e
SRC=assets-src/1041uuu
build() { # file id crop(w:h:x:y or "") frames w h
  f=$1; id=$2; crop=$3; n=$4; w=$5; h=$6
  cols=$((4000 / w)); [ $cols -gt $n ] && cols=$n
  rows=$(( (n + cols - 1) / cols ))
  out=public/scenes/$id; mkdir -p $out
  pre=""; [ -n "$crop" ] && pre="crop=$crop,"
  ffmpeg -v error -y -i $SRC/$f -vf "${pre}tile=${cols}x${rows}" -frames:v 1 -pix_fmt rgb24 $out/sheet.png
  # 16:9 picker still, nearest-neighbour so pixels stay square
  ffmpeg -v error -y -i $SRC/$f -vf "select=eq(n\,0),${pre}scale=640:360:force_original_aspect_ratio=increase:flags=neighbor,crop=640:360" -frames:v 1 $out/thumb.png
  echo "$id cols=$cols rows=$rows $(du -k $out/sheet.png | cut -f1)KB"
}
build _Gallery_b_b07.gif   sakura-cat      ""           128 250 144
build _Gallery_b_b08.gif   spring-skytree  ""           32  250 144
build _Gallery_b_b16.gif   koi-pond        ""           16  250 144
build _Gallery_b_b18.gif   snow-deer       ""           32  250 144
build _Gallery_b_b27.gif   river-morning   ""           64  500 288
build _Gallery_c_c02.gif   maple-egret     ""           64  250 144
build _Gallery_c_c16.gif   night-highway   ""           32  250 139
build _Gallery_mehico01.gif stadium-path   250:143:4:3  8   250 143
build _Gallery_oarai.gif   oarai-lighthouse ""          256 250 160
