#!/bin/bash
cd "$(dirname "$0")/.."
mapfile -t q < <(python -c "import json;print('\n'.join(json.load(open('gen/v/variants.json'))))" | tr -d '\r')
w(){ for ((i=$1;i<${#q[@]};i+=3)); do v=${q[$i]}; [ -s dist/mooshi-ad-$v.mp4 ] || bash tools/rv.sh $v; done; }
w 0 & w 1 & w 2 & wait
touch dist/retry.done
