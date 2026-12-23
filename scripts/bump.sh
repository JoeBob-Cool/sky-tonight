#!/bin/sh
# Give every app file a new version tag so phones load the new code instead of a cached copy.
v=$(date +%s)
sed -i -E "s/\?v=[0-9]+/?v=$v/g" index.html js/app.js js/data.js js/moon3d.js
echo "version $v"
