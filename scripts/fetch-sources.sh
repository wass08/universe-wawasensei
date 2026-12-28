# Downloads the raw sources into assets-src/ (not committed). Licenses are listed in README.md.
cd "$(dirname "$0")/../assets-src" || exit 1
get() { [ -s "$2" ] || curl -s -L -m 280 -o "$2" -w "%{http_code} %{size_download} $2\n" "$1"; }
G="https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&SRS=EPSG:4326&FORMAT=image/jpeg"
# Whole Earth in 8 tiles of 90 x 90 degrees, then two close-ups around New York.
for lon in -180 -90 0 90; do for lat in -90 0; do
  B="$lon,$lat,$((lon+90)),$((lat+90))"
  get "$G&LAYERS=BlueMarble_ShadedRelief_Bathymetry&WIDTH=2048&HEIGHT=2048&BBOX=$B" "day_${lon}_${lat}.jpg"
  get "$G&LAYERS=VIIRS_Black_Marble&WIDTH=2048&HEIGHT=2048&BBOX=$B" "night_${lon}_${lat}.jpg"
done; done
get "$G&LAYERS=VIIRS_Black_Marble&WIDTH=2048&HEIGHT=2048&BBOX=-79.97,34.77,-67.97,46.77" night_ny1.jpg
get "$G&LAYERS=BlueMarble_ShadedRelief_Bathymetry&WIDTH=2048&HEIGHT=2048&BBOX=-79.97,34.77,-67.97,46.77" day_ny1.jpg
T=https://raw.githubusercontent.com/mrdoob/three.js/r180/examples/textures/planets
get $T/earth_bump_roughness_clouds_4096.jpg brc_4096.jpg
get "https://eoimages.gsfc.nasa.gov/images/imagerecords/57000/57747/cloud_combined_8192.tif" clouds_8192.tif
S=https://data.cityofnewyork.us/resource
soc() { [ -s "$2" ] || curl -s -m 280 -G "$S/$1.json" --data-urlencode "\$limit=60000" --data-urlencode "\$where=$3" --data-urlencode "\$select=$4" -o "$2" -w "%{http_code} %{size_download} $2\n"; }
soc 5zhs-2jue buildings_core.json "within_box(the_geom, 40.790, -74.006, 40.738, -73.944)" "the_geom,height_roof,ground_elevation"
soc 5zhs-2jue buildings_far.json "within_box(the_geom, 40.745, -74.022, 40.698, -73.965) AND height_roof > 90" "the_geom,height_roof,ground_elevation"
soc inkn-q76z streets.json "within_box(the_geom, 40.792, -74.015, 40.735, -73.935)" "the_geom,rw_type,streetwidth,full_street_name,trafdir"
ls -la
