#!/bin/bash
# usage: rv.sh <variant>  -> renders with that variant's middle clip from gen/v/mid.json
cd "$(dirname "$0")/.."
export PYTHONIOENCODING=utf-8 VARIANT=$1
eval "$(python -c "import json,sys;m=json.load(open('gen/v/mid.json'))['$1'];print('export MID_SRC=\"%s\" MID_START=%s MID_LEN=%s MID_DUB=%s'%(m['src'],m['start'],m['len'],int(m['dub'])))")"
python render_ad_diagonal.py > dist/log-$1.txt 2>&1
