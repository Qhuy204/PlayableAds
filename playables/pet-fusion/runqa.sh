#!/bin/bash
cd /d/PlayableAds/playables/pet-fusion || exit 1
node qa/run.mjs > qa/out/qa.log 2>&1
echo "PASS: $(grep -c ^PASS qa/out/qa.log)"
grep ^FAIL qa/out/qa.log | head -6
tail -2 qa/out/qa.log
