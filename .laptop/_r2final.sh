cd /c/wt-revamp
L=/c/wt-revamp-baseline/laptop
lane() { # port tag
  node .laptop/capture.mjs $2_d15 --only laptop --vps 1280x720 --dpr 1.5 --scale compact --port $1 --workers 3 > $L/_$2_d15.log 2>&1
  node .laptop/capture.mjs $2_d1 --only laptop --vps 1366x768,1920x1080 --dpr 1 --scale compact --port $1 --workers 3 > $L/_$2_d1.log 2>&1
  node .laptop/capture.mjs $2_d15x --only laptop --extra --vps 1280x720 --dpr 1.5 --scale compact --port $1 --workers 3 > $L/_$2_d15x.log 2>&1
  node .laptop/capture.mjs $2_d1x --only laptop --extra --vps 1366x768,1920x1080 --dpr 1 --scale compact --port $1 --workers 3 > $L/_$2_d1x.log 2>&1
  node .laptop/capture.mjs $2_small --only small --port $1 --workers 3 > $L/_$2_small.log 2>&1
  echo done > $L/_$2.done
}
rm -f $L/_fh.done $L/_fbs.done
lane 5240 fh &
lane 5250 fbs &
wait
