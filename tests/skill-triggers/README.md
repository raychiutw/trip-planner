# Skill 觸發率 fixture

放 `<skill>.json`（每筆 `{query, should_trigger}`），用來量某個 skill 的 description 對真實中文問法的命中率
（`should_trigger: false` 是**反例** —— 語意接近但應該路由到別的 skill）。

目前沒有 fixture：本專案的 tp skill 已於 ADR-0018 退場（只剩 `tp-daily-check`，在 `trip-planner-agent` repo）。
之後若在本 repo 新增 skill，再把它的 fixture 放這裡。
