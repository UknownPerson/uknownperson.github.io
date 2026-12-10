#!/bin/bash
# 改动后的检查入口。用法：
#   bash scripts/check.sh fast   快速档：同步构建 + 每类问题一条代表（390 宽），并行，约 1 分钟
#   bash scripts/check.sh full   完整档：全部宽度/倍率/主题/路由矩阵，分片并行，推送前或大改动后跑
#   加 --no-build 跳过同步构建。结果逐项汇总，任何一项失败退出码非 0。
# 代表关系（快速档里每个已修过的问题至少有一条）：
#   字形微变/重影 → check-glyph-handoff   圆点左上角闪 → check-dot-flash   落定瞬移 → check-final-frame
#   快速连续切换 → check-flyer-carry + check-interrupt   途中改主意画面跳 → check-continuity
#   浮现顺序/落定状态一致 → check-interrupt（对比落定快照含 reveals）
#   共享元素（模板里 data-shared 的全部，自动遍历）落定偏差 → check-shared（页内 + 整页过渡最后一帧）
set -u
cd "$(dirname "$0")/.."
export NODE_PATH=${NODE_PATH:-/opt/node22/lib/node_modules}
MODE=${1:-fast}; shift || true
[[ " $* " == *" --no-build "* ]] || bash scripts/build-fixture.sh </dev/null || exit 2
mkdir -p /tmp/check-out; rm -f /tmp/check-out/*.log /tmp/check-out/*.rc
J=()
add() { J+=("$1|$2"); }   # 名字|命令
if [ "$MODE" = fast ]; then
  add glyph      "node scripts/check-glyph-handoff.js --w=390 --dpr=3 --theme=light"
  add dot-flash  "WIDTHS=390 DPRS=3 node scripts/check-dot-flash.js"
  add flyer      "WIDTHS=390 POINTS=0.4 node scripts/check-flyer-carry.js"
  add final      "QUICK=1 STRIDE=3 node scripts/check-final-frame.js --w=390"
  add interrupt  "STRIDE=4 POINTS=0.4 node scripts/check-interrupt.js"
  add continuity "STRIDE=5 POINTS=0.4 node scripts/check-continuity.js"
  add shared-page "QUICK=1 STRIDE=3 node scripts/check-shared.js --dprs=3 --mode=page"
  add shared-doc  "node scripts/check-shared.js --dprs=1,3 --mode=doc"
  add hover-open  "node scripts/check-hover-open.js"
  add extra-rows  "node scripts/check-extra-rows.js"
else
  for w in 390 820 1280; do
    add final-$w   "node scripts/check-final-frame.js --w=$w"
    add glyph-$w   "node scripts/check-glyph-handoff.js --w=$w"
    add dot-$w     "WIDTHS=$w node scripts/check-dot-flash.js"
    add flyer-$w   "WIDTHS=$w node scripts/check-flyer-carry.js"
  done
  add shared-page-1 "node scripts/check-shared.js --dprs=1 --mode=page"
  add shared-page-3 "node scripts/check-shared.js --dprs=3 --mode=page"
  add shared-doc    "node scripts/check-shared.js --dprs=1,3 --mode=doc"
  add hover-open  "node scripts/check-hover-open.js"
  add extra-rows  "node scripts/check-extra-rows.js"
  add hover-open    "node scripts/check-hover-open.js"
  add extra-rows  "node scripts/check-extra-rows.js"
  add extra-rows    "node scripts/check-extra-rows.js"
  for i in 0 1 2; do
    add interrupt-$i  "SHARD=$i/3 node scripts/check-interrupt.js"
    add continuity-$i "SHARD=$i/3 node scripts/check-continuity.js"
  done
fi
S=$(date +%s)
run() { n=${1%%|*}; c=${1#*|}; s=$(date +%s); bash -c "$c" >/tmp/check-out/$n.log 2>&1; echo $? >/tmp/check-out/$n.rc; echo "$n $(( $(date +%s)-s ))s rc=$(cat /tmp/check-out/$n.rc)"; }
export -f run
printf '%s\n' "${J[@]}" | xargs -P ${JOBS:-4} -I{} bash -c 'run "{}"'
FAIL=0
for j in "${J[@]}"; do n=${j%%|*}; if [ "$(cat /tmp/check-out/$n.rc 2>/dev/null)" != 0 ]; then FAIL=1; echo "---- ✗ $n"; grep -E "✗|FAIL|ERROR|Error|FAILED" /tmp/check-out/$n.log | head -8; fi; done
echo "$MODE: $([ $FAIL = 0 ] && echo 全部通过 || echo 有失败，完整输出在 /tmp/check-out/NAME.log)，总耗时 $(( $(date +%s)-S ))s"
exit $FAIL
