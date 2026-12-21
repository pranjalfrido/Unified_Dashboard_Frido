cd /c/wt-revamp
L=/c/wt-revamp-baseline/laptop
node .laptop/hover_test.mjs --extra --dpr 1.5 --scale compact --vp 1280x720 --workers 3 > $L/_fh_hover15x.log 2>&1; cp $L/hover_test_extra.json $L/hover_fin_d15x.json
node .laptop/hover_test.mjs --dpr 1.5 --scale compact --vp 1280x720 --workers 3 > $L/_fh_hover15.log 2>&1; cp $L/hover_test.json $L/hover_fin_d15.json
node .laptop/hover_test.mjs --dpr 1 --scale compact --vp 1366x768 --workers 3 > $L/_fh_hover1366.log 2>&1; cp $L/hover_test.json $L/hover_fin_1366.json
node .laptop/hover_test.mjs --dpr 1 --scale compact --vp 1920x1080 --workers 3 > $L/_fh_hover1920.log 2>&1; cp $L/hover_test.json $L/hover_fin_1920.json
node .laptop/theme_scan.mjs --tag fin2 --workers 2 > $L/_fin2_theme_main.log 2>&1
node .laptop/theme_scan.mjs --extra --tag fin2 --workers 2 > $L/_fin2_theme_extra.log 2>&1
echo d > $L/_hov.done
