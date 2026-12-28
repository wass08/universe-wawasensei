# Stitches the NASA tiles into 8K / 4K equirectangular maps in public/earth.
cd "$(dirname "$0")/../assets-src" || exit 1
O=../public/earth
for k in day night; do
  I=""; for lat in 0 -90; do for lon in -180 -90 0 90; do I="$I -i ${k}_${lon}_${lat}.jpg"; done; done
  ffmpeg -loglevel error -y $I -filter_complex "[0][1][2][3]hstack=4[n];[4][5][6][7]hstack=4[s];[n][s]vstack" -frames:v 1 -q:v 3 $O/${k}_8k.jpg
  ffmpeg -loglevel error -y -i $O/${k}_8k.jpg -vf scale=4096:-2 -q:v 3 $O/${k}_4k.jpg
  cp ${k}_ny1.jpg $O/${k}_ny.jpg
done
# Bump, roughness (water) and clouds in one image.
cp brc_4096.jpg $O/relief_water_clouds_4k.jpg
ls -la $O
